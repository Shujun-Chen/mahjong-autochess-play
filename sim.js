/* 核心循环：状态、时间与战斗结算（依赖 sim-const.js） */
(function (root) {
  'use strict';
  const C = root.TDSimConst;
  const { WEAR_TIERS, MODULES, STRONG_TYPES, STRATEGIES } = C;

  class Game {
    constructor(opts = {}) {
      this.seed = opts.seed !== undefined ? opts.seed : 20261226;
      this.p = Object.assign({}, C.DEFAULT_PARAMS, opts.params || {});
      this.p.artifactEveryCycles = Math.max(1, Math.floor(Number(this.p.artifactEveryCycles) || 4));
      this.rng = C.mulberry32(this.seed);
      this.artifactDefs = (opts.artifacts || C.buildDefaultArtifacts()).slice(0, this.p.artifactCount);
      this.fusionPairs = (opts.fusions || C.DEFAULT_FUSIONS).map(x => x.slice());
      this.persistStore = opts.persistStore || null;

      this.buckets = Array.from({ length: 8 }, () => []);
      this.wear = { '主窑': 0, '外墙': 0, '烟囱': 0, '门': 0, '栈道': 0, '粮仓': 0 };
      this.repairPoints = 0;
      this.permanentUnlocks = [];
      if (this.persistStore && typeof this.persistStore.load === 'function') {
        try {
          const saved = this.persistStore.load();
          if (saved) {
            if (Array.isArray(saved.buckets) && saved.buckets.length === 8) this.buckets = saved.buckets.map(a => (a || []).slice(-3));
            if (saved.wear) for (const m of MODULES) if (typeof saved.wear[m] === 'number') this.wear[m] = Math.max(0, Math.min(3, saved.wear[m]));
            if (typeof saved.repairPoints === 'number') this.repairPoints = Math.max(0, Math.min(this.p.maxRepairPoints, saved.repairPoints));
            if (Array.isArray(saved.permanentUnlocks)) this.permanentUnlocks = saved.permanentUnlocks.slice();
          }
        } catch (e) {}
      }
      this.log = [];
      this.uiEvents = [];
      this._logId = 0; this._enemyId = 0; this._towerId = 0;
      this._runNumber = 0;
      this.startNewRun(true);
    }

    get runNumber() { return this._runNumber; }

    startNewRun(initial = false) {
      if (!initial) {
        this.savePersist();
        this._runNumber += 1;
      } else this._runNumber = 1;
      this.rng = C.mulberry32(C.hashSeed(this.seed, this.runNumber));
      // 对子供牌：每轮 12 种各 artifactDeckCopies 张洗成牌组，牌序按局号+轮次固定可预告，用完自动续洗下一轮
      this.artifactDeck = [];
      this._deckRound = 0;
      this.ensureArtifactDeck(this.artifactDefs.length * (this.p.artifactDeckCopies || 3));
      this.artifactCursor = 0;
      this._artifactCycleAcc = 0;
      this.pendingArtifacts = 0;
      this.unmountedArtifacts = [];

      this.graceRemaining = 0;
      this.runWear = { '主窑': 0, '外墙': 0, '烟囱': 0, '门': 0, '栈道': 0, '粮仓': 0 };
      if (this.p.wearPersistMode === 'carry') for (const m of MODULES) this.runWear[m] = this.wear[m];
      this.towers = [];
      this.enemies = [];
      this.strongQueue = [];
      this.gold = this.p.startGold;
      this.difficulty = this.p.startDifficulty;
      this.cyclePowerMul = 1;
      this.integrity = this.p.baseIntegrityMax;
      this.reserve = this.p.maxReserve;
      this.cooldown = 0;
      if (initial) { this.strategy = '均衡'; this.autoPilot = false; }
      this.artifactAutoMount = true;
      this.isUnfocused = false;

      this.timeGame = 0; this.runElapsedGame = 0;
      this.cycleIndex = 0; this.cycleElapsed = 0;
      this.strongTriggeredThisCycle = false;
      this.breachIncomeRemainingCycles = 0;
      this.breachThisCycle = false; this.leaksThisCycle = 0;
      this.cyclesSinceClean = 0;
      this._consecutiveBreachCount = 0;
      this._lastBreachGameTime = undefined;
      this.backlogGame = 0; this.catchup = null; this._suspendGameSecAcc = 0;
      this._repairOrderCd = 0; // 修复点常设指令的计时器
      this._gameAcc = 0; this._spawnAcc = 0; this._goldFullAcc = 0;
      this._wallLeakAcc = 0; this._autoCd = 0;
      this.nightEventsThisNight = 0;
      this._nightTempRepair = 0;
      this._nightTimerReal = 0;
      if (initial || this._autoRetiredThisStep === undefined) { /* noop */ }
      this._pendingNewRun = false;
      this.runStats = {
        breaches: 0, kills: 0, leaks: 0, incomeEarned: 0, fusions: 0,
        operations: { '修窑': 0, '升塔': 0, '换策略': 0, '不做': 0, '挂构件': 0 },
        autoOps: 0, manualOps: 0
      };
      this.addLog('第 ' + this.runNumber + ' 局开始（塔位清空、金币与难度归零；窑外观、修复点、学习记录保留）', '局');
    }

    retire(reason) {
      this._pendingNewRun = false;
      this._nightTempRepair = 0;
      this.grantRepairPoints(1, reason || '收工');
      this._wearModule('主窑', '收工');
      this.startNewRun(false);
    }

    ensureArtifactDeck(uptoCount) {
      const ids = this.artifactDefs.map(a => a.id);
      const copies = Math.max(1, this.p.artifactDeckCopies || 3);
      const ratio = Math.max(0, Math.min(1, Number(this.p.fusionClusterRatio) || 0));
      while (this.artifactDeck.length < uptoCount) {
        const round = this._deckRound++;
        if (ratio > 0 && copies === 3) {
          this.artifactDeck = this.artifactDeck.concat(this._buildClusteredArtifactBag(round, ratio));
          continue;
        }
        const bag = [];
        for (let c = 0; c < copies; c++) for (const id of ids) bag.push(id);
        const deckRng = C.mulberry32(C.hashSeed(this.seed + 101, this.runNumber * 1009 + round));
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(deckRng() * (i + 1));
          const tmp = bag[i]; bag[i] = bag[j]; bag[j] = tmp;
        }
        this.artifactDeck = this.artifactDeck.concat(bag);
      }
    }

    _buildClusteredArtifactBag(round, ratio) {
      const ids = this.artifactDefs.map(a => a.id);
      const rng = C.mulberry32(C.hashSeed(this.seed + 505, this.runNumber * 1009 + round));
      const used = {}; ids.forEach(id => { used[id] = 0; });
      const pairBlocks = [];
      for (const [a, b] of this.fusionPairs) {
        if (a === b || ids.indexOf(a) < 0 || ids.indexOf(b) < 0) continue;
        for (let k = 0; k < 3; k++) pairBlocks.push([a, b]);
      }
      for (let i = pairBlocks.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1)); const t = pairBlocks[i]; pairBlocks[i] = pairBlocks[j]; pairBlocks[j] = t;
      }
      const nBlocks = Math.round(18 * ratio), blocks = [];
      let picked = 0;
      for (const b of pairBlocks) {
        if (picked >= nBlocks) break;
        if (used[b[0]] < 3 && used[b[1]] < 3) {
          used[b[0]]++; used[b[1]]++;
          blocks.push(rng() < 0.5 ? [b[0], b[1]] : [b[1], b[0]]);
          picked++;
        }
      }
      const singles = [];
      for (const id of ids) while (used[id] < 3) { singles.push(id); used[id]++; }
      for (let i = singles.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1)); const t = singles[i]; singles[i] = singles[j]; singles[j] = t;
      }
      for (let i = 0; i < singles.length; i += 2) blocks.push(singles.slice(i, i + 2));
      for (let i = blocks.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1)); const t = blocks[i]; blocks[i] = blocks[j]; blocks[j] = t;
      }
      return blocks.flat();
    }

    savePersist() {
      if (this.persistStore && typeof this.persistStore.save === 'function') {
        try {
          this.persistStore.save({ buckets: this.buckets, wear: this.wear, repairPoints: this.repairPoints, permanentUnlocks: this.permanentUnlocks });
        } catch (e) {}
      }
    }

    get difficultyHpMul() { return Math.pow(this.p.difficultyBase, this.difficulty); }
    currentCycleSeconds() { return this.p.cycleSeconds - (this.runWear['烟囱'] === 3 ? this.p.chimneyCycleReductionSec : 0); }
    effectiveCooldownSeconds() { return this.p.cooldownSeconds + (this.runWear['门'] === 3 ? this.p.doorCooldownAddSec : 0); }
    get incomeMul() {
      return (this.breachIncomeRemainingCycles > 0 ? this.p.breachIncomeMul : 1) * (this.runWear['粮仓'] === 3 ? 1 - this.p.moduleEffect : 1);
    }
    get enemySpeedMul() { return this.runWear['外墙'] === 3 ? 1 + this.p.moduleEffect : 1; }
    getLeakReduce() {
      let r = 0;
      for (const t of this.towers) {
        for (const id of t.artifacts) {
          const def = this.artifactDefs.find(a => a.id === id);
          if (def && def.dimKey === 'leakReduce') r += this.p.leakReducePerArtifact;
        }
        for (const id of (t.pairs || [])) {
          const def = this.artifactDefs.find(a => a.id === id);
          if (def && def.dimKey === 'leakReduce') r += this.p.leakReducePerArtifact * this.p.pairBonusMul;
        }
      }
      return Math.min(this.p.maxLeakReduce, r);
    }
    strongWindowStart() {
      const L = this.currentCycleSeconds();
      const baseStart = L * (this.p.calmRatio + this.p.denseRatio);
      return Math.max(0, baseStart - (this.runWear['主窑'] === 3 ? this.p.strongEarlySec : 0));
    }
    get currentStrongTypeThisCycle() { return STRONG_TYPES[this.cycleIndex % 3]; }
    nextStrongPreview() {
      const L = this.currentCycleSeconds(), start = this.strongWindowStart();
      if (!this.strongTriggeredThisCycle && this.cycleElapsed < start) {
        return { type: this.currentStrongTypeThisCycle, inSeconds: start - this.cycleElapsed };
      }
      const nextType = STRONG_TYPES[(this.cycleIndex + 1) % 3];
      return { type: nextType, inSeconds: Math.max(0, L - this.cycleElapsed) + L * (this.p.calmRatio + this.p.denseRatio) };
    }

    addLog(text, kind = '系统') {
      this.log.push({ id: ++this._logId, t: this.timeGame, run: this.runNumber, text, kind });
      if (this.log.length > 400) this.log.splice(0, this.log.length - 400);
    }

    formatClock(sec) {
      const s = Math.max(0, Math.floor(sec));
      const m = Math.floor(s / 60) % 60, h = Math.floor(s / 3600) % 24;
      return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }

    // ---------- 时间与追平 ----------
    step(realSeconds, opts = {}) {
      if (!(realSeconds > 0)) return;
      const unfocused = !!opts.unfocused;
      this.isUnfocused = unfocused;
      this.realTime = (this.realTime || 0) + realSeconds;
      this._advanceRealDrivers(realSeconds, unfocused);
      // gameTimeScale：多线沙盘页面有焦点时的注意力分配实验倍率；不传时行为完全不变
      const useGameScale = !unfocused && typeof opts.gameTimeScale === 'number' && isFinite(opts.gameTimeScale);
      const gs = useGameScale ? Math.max(0, Math.min(1, opts.gameTimeScale)) : (unfocused ? this.p.unfocusedTimeScale : 1);
      this.advanceGame(realSeconds * gs);

      if (!unfocused && this.catchup) {
        const rate = this.p.catchupMaxGameSeconds / this.p.catchupMaxRealSeconds;
        const roomReal = this.p.catchupMaxRealSeconds - this.catchup.elapsedReal;
        const sliceReal = Math.max(0, Math.min(realSeconds, roomReal));
        const gSec = Math.min(this.catchup.remainingGame, sliceReal * rate);
        if (gSec > 0) this.advanceGame(gSec);
        if (!this.catchup) return;
        this.catchup.remainingGame -= gSec;
        this.catchup.elapsedReal += sliceReal;
        if (this.catchup.remainingGame <= 1e-6 || this.catchup.elapsedReal >= this.p.catchupMaxRealSeconds - 1e-6) {
          const left = Math.max(0, this.catchup.remainingGame);
          this.catchup = null;
          this.addLog('追平结束' + (left > 0.01 ? '，受 ' + this.p.catchupMaxRealSeconds + ' 秒上限限制未补 ' + left.toFixed(1) + ' 游戏秒' : '，配额已补齐'), '时间');
        }
      }
    }

    // 模拟被完全挂起（系统休眠/标签页冻结，逻辑未跑）：按 1/4 倍速计入积压，回来追平
    suspend(realSeconds, opts = {}) {
      this.isUnfocused = true;
      this.realTime = (this.realTime || 0) + realSeconds;
      this._advanceRealDrivers(realSeconds, true);
      this.backlogGame = (this.backlogGame || 0) + realSeconds * this.p.unfocusedTimeScale;
      if (opts.resumeImmediately) this.resumeFromUnfocus();
    }

    resumeFromUnfocus() {
      this.isUnfocused = false;
      const pending = this.pendingArtifacts || 0;
      if (pending > 0) {
        const grant = Math.min(pending, this.p.artifactReturnMax);
        const overflow = pending - grant;
        this.pendingArtifacts = 0;
        for (let i = 0; i < grant; i++) this._issueOneArtifact('失焦归来摊派');
        const goldBack = overflow * this.p.artifactOverflowGold;
        if (goldBack > 0) this.gold += goldBack;
        this.addLog('失焦构件结算：摊派 ' + grant + ' 张' + (overflow > 0 ? '，其余 ' + overflow + ' 张折算金币 +' + goldBack : ''), '叠层');
      }
      const b = this.backlogGame || 0;
      if (b > 0) {
        if (this.catchup) {
          const room = Math.max(0, this.p.catchupMaxGameSeconds - this.catchup.remainingGame);
          const add = Math.min(b, room);
          const skip = b - add;
          this.catchup.remainingGame += add;
          this.backlogGame = 0;
          if (skip > 1e-6) this.addLog('追平中合并积压：追加 ' + add.toFixed(1) + ' 游戏秒，跳过 ' + skip.toFixed(1) + ' 游戏秒未追平', '时间');
          else this.addLog('追平中合并积压：追加 ' + add.toFixed(1) + ' 游戏秒', '时间');
        } else {
          const allow = Math.min(b, this.p.catchupMaxGameSeconds);
          const skip = b - allow;
          this.backlogGame = 0;
          this.catchup = { remainingGame: allow, elapsedReal: 0 };
          if (skip > 1e-6) this.addLog('回焦追平：积压 ' + b.toFixed(1) + ' 游戏秒，跳过 ' + skip.toFixed(1) + ' 游戏秒未追平', '时间');
          else this.addLog('回焦追平：积压 ' + b.toFixed(1) + ' 游戏秒开始补跑', '时间');
        }
      }
    }

    _advanceRealDrivers(realSeconds, unfocused) {
      this._chimneyRealAcc = (this._chimneyRealAcc || 0) + realSeconds / 3600;
      while (this._chimneyRealAcc >= this.p.chimneyRealHoursPerTier) {
        this._chimneyRealAcc -= this.p.chimneyRealHoursPerTier;
        this._wearModule('烟囱', '按真实时间累积堵塞');
      }
      if (unfocused) {
        this._boardwalkRealAcc = (this._boardwalkRealAcc || 0) + realSeconds / 3600;
        while (this._boardwalkRealAcc >= this.p.boardwalkRealHoursPerTier) {
          this._boardwalkRealAcc -= this.p.boardwalkRealHoursPerTier;
          this._wearModule('栈道', '失焦期间持续运行（栈道异常在状态条标出）');
        }
        this._nightTimerReal = (this._nightTimerReal || 0) + realSeconds;
        const np = this.p.nightProfile || 'default';
        if (np === 'default' || !C.NIGHT_PROFILES[np]) {
          const interval = this.p.nightEventRealMinutes * 60;
          while (this._nightTimerReal >= interval) {
            this._nightTimerReal -= interval;
            if (this.nightEventsThisNight < this.p.nightMaxPerNight) this._drawNightEvent();
          }
        } else {
          const prof = C.NIGHT_PROFILES[np];
          const interval = (prof.intervalMin || this.p.nightEventRealMinutes) * 60;
          const maxN = prof.maxPerNight !== null ? prof.maxPerNight : this.p.nightMaxPerNight;
          while (this._nightTimerReal >= interval) {
            this._nightTimerReal -= interval;
            if (this.nightEventsThisNight < maxN) this._drawNightEvent();
          }
        }
      }
    }

    advanceGame(seconds) {
      if (!(seconds > 0)) return;
      const h = 1 / this.p.logicStepHz;
      this._gameAcc = (this._gameAcc || 0) + seconds;
      let guard = 0;
      while (this._gameAcc + 1e-9 >= h && guard < 500000) {
        this._gameAcc -= h;
        this._stepFixed(h);
        guard++;
      }
      if (this._gameAcc < 0) this._gameAcc = 0;
    }

    _stepFixed(dt) {
      this.timeGame += dt;
      if (this.graceRemaining > 0) this.graceRemaining = Math.max(0, this.graceRemaining - dt);
      if (this.integrity < this.p.baseIntegrityMax) this.integrity = Math.min(this.p.baseIntegrityMax, this.integrity + this.p.integrityRegenPerSec * dt);
      this.runElapsedGame += dt;

      if (this.reserve < this.p.maxReserve) {
        this.cooldown += dt;
        const cdNeed = this.effectiveCooldownSeconds();
        while (this.cooldown >= cdNeed - 1e-6 && this.reserve < this.p.maxReserve) {
          this.cooldown -= cdNeed;
          this.reserve += 1;
        }
        if (this.reserve >= this.p.maxReserve) this.cooldown = 0;
      }

      this.cycleElapsed += dt;
      const L = this.currentCycleSeconds();
      const sStart = this.strongWindowStart();
      if (!this.strongTriggeredThisCycle && this.cycleElapsed >= sStart) {
        this.strongTriggeredThisCycle = true;
        this._triggerStrongWave(L, sStart);
      }
      for (let i = this.strongQueue.length - 1; i >= 0; i--) {
        this.strongQueue[i].at -= dt;
        if (this.strongQueue[i].at <= 0) {
          this._spawnEnemy(this.strongQueue[i].type, 0);
          this.strongQueue.splice(i, 1);
        }
      }
      const rate = this.densityAtPhase(this.cycleElapsed / L) * this.p.spawnRateScale;
      this._spawnAcc = (this._spawnAcc || 0) + rate * dt;
      while (this._spawnAcc >= 1) { this._spawnAcc -= 1; this._spawnEnemy('小怪', 0); }

      this._updateTowers(dt);
      this._updateEnemies(dt);

      if (this.gold >= this.p.goldFullThreshold) {
        this._goldFullAcc = (this._goldFullAcc || 0) + dt;
        if (this._goldFullAcc >= this.p.goldFullSeconds) {
          this._goldFullAcc = 0;
          this._wearModule('粮仓', '金币长期满仓未花');
        }
      } else this._goldFullAcc = 0;

      while (this.cycleElapsed >= this.currentCycleSeconds() - 1e-9) {
        this.cycleElapsed -= this.currentCycleSeconds();
        if (this.cycleElapsed < 0) this.cycleElapsed = 0;
        this._completeCycle();
      }

      if (this._pendingNewRun) {
        this._pendingNewRun = false;
        this.addLog('触发收工（难度达到 ' + this.p.autoRetireDifficulty + '；外观磨损、修复点与学习记录跨局保留）', '收工');
        this.retire('收工');
        return;
      }
      if (this.autoPilot && this.p.autoBuyRepairPointWhenRich && this.gold >= this.p.richGoldThreshold && this.getTotalRepairPoints() < this.p.maxRepairPoints) {
        this.buyRepairPoint();
      }
      // 修复点常设指令（乙加转正，默认 priority）：自动托管下每 60 游戏秒按优先级花一次
      if (this.autoPilot && this.p.repairPointAutoSpend === 'priority') {
        this._repairOrderCd = (this._repairOrderCd || 0) - dt;
        if (this._repairOrderCd <= 0) { this._repairOrderCd = C.REPAIR_POINT_AUTO_EVERY_SEC; this.autoSpendRepairPoints(); }
      }
      // 自动托管：有储备且局面触发决策时执行（确定性）
      if (this.autoPilot && this.reserve >= 1) {
        this._autoCd = (this._autoCd || 0) - dt;
        if (this._autoCd <= 0) {
          this._autoCd = 3; // 每 3 游戏秒最多评估一次自动操作
          this.runAutoDecision();
        }
      }
    }

    densityAtPhase(phase) {
      const u = Math.max(0, Math.min(1, phase));
      const rise = C.smoothstep((u - 0.22) / 0.48);
      const fall = 1 - 0.42 * C.smoothstep((u - 0.84) / 0.16);
      return this.p.spawnRateCalm + (this.p.spawnRatePeak - this.p.spawnRateCalm) * rise * fall + this.p.spawnRateCalm * 0.15 * (1 - fall);
    }

    _completeCycle() {
      this.cycleIndex += 1;
      if (this.p.powerCreepPerCycle > 0) this.cyclePowerMul *= (1 + this.p.powerCreepPerCycle);
      if (!this.breachThisCycle) {
        this.cyclesSinceClean += 1;
        if (this.p.repairPointEveryCleanCycles > 0 && this.cyclesSinceClean % this.p.repairPointEveryCleanCycles === 0) {
          this.grantRepairPoints(1, '连续无受创周期（实验口径）');
        }
      } else this.cyclesSinceClean = 0;
      this.breachThisCycle = false;
      this.leaksThisCycle = 0;
      if (this.breachIncomeRemainingCycles > 0) {
        this.breachIncomeRemainingCycles -= 1;
        if (this.breachIncomeRemainingCycles === 0) this.addLog('受创满 ' + this.p.breachIncomeCycles + ' 个周期，金币收入自动恢复', '收入');
      }
      this.strongTriggeredThisCycle = false;
      this.strongQueue = [];
      if (this.p.artifactEnabled) {
        this._artifactCycleAcc = (this._artifactCycleAcc || 0) + 1;
        while (this._artifactCycleAcc >= this.p.artifactEveryCycles) {
          this._artifactCycleAcc -= this.p.artifactEveryCycles;
          if (this.isUnfocused) this.pendingArtifacts += 1;
          else this._issueOneArtifact('周期发放');
        }
      }
    }

    _triggerStrongWave(L, sStart) {
      const type = this.currentStrongTypeThisCycle;
      const count = Math.floor(this.p.strongPerWindowMin + this.rng() * (this.p.strongPerWindowMax - this.p.strongPerWindowMin + 1));
      const span = Math.max(2, L - sStart);
      for (let i = 0; i < count; i++) this.strongQueue.push({ type, at: (span * (i + 1)) / (count + 1) });
      this.reserve += 1;
      this.cooldown = 0;
      this.addLog('强怪窗口：' + type + '型 ' + count + ' 只；获得额外操作 1 次，冷却重置', '强怪');
      this.uiEvents.push({ type: 'strong', strongType: type }); // 有界队列：上限 64 条防长跑无界堆积
      if (this.uiEvents.length > 64) this.uiEvents.splice(0, this.uiEvents.length - 64);
    }

    _spawnEnemy(type, progress, hpOverride) {
      const baseHp = this.p.enemyHpBase * this.difficultyHpMul * (this.cyclePowerMul || 1);
      let maxHp = baseHp, speed = this.p.enemySpeedBase, armor = 0, leak = this.p.smallLeakDamage;
      if (type === '护甲') { maxHp = baseHp * this.p.strongHpMul; speed *= 0.95; armor = this.p.armorValue; leak = this.p.strongLeakDamage; }
      else if (type === '快速') { maxHp = baseHp * this.p.fastHpMul; speed *= this.p.fastSpeedMul; leak = this.p.strongLeakDamage; }
      else if (type === '分裂') { maxHp = baseHp * this.p.splitHpMul; speed *= 1.05; leak = this.p.strongLeakDamage; }
      if (hpOverride !== undefined) maxHp = hpOverride;
      const e = { id: ++this._enemyId, type, progress, hp: maxHp, maxHp, speed, armor, leak };
      this.enemies.push(e);
      return e;
    }

    _updateEnemies(dt) {
      const spdMul = this.enemySpeedMul / this.p.pathLengthScale;
      const survivors = [];
      let leakReduce = null; // 同一固定步内减伤不变，多只漏怪只算一次
      for (const e of this.enemies) {
        e.progress += e.speed * spdMul * dt;
        if (e.progress >= 1) {
          this.leaksThisCycle += 1;
          this.runStats.leaks += 1;
          if (leakReduce === null) leakReduce = this.getLeakReduce();
          const leakDmg = e.leak * (1 - leakReduce);
          this.integrity = Math.max(0, this.integrity - leakDmg);
          this._wallLeakAcc = (this._wallLeakAcc || 0) + leakDmg;
          while (this._wallLeakAcc >= this.p.wallLeakPerTier) {
            this._wallLeakAcc -= this.p.wallLeakPerTier;
            this._wearModule('外墙', '漏怪扣血累积');
          }
          if (this.integrity <= 0 && this.graceRemaining <= 0) {
            this._triggerBreach();
            this.integrity = this.p.baseIntegrityMax;
          }
        } else survivors.push(e);
      }
      this.enemies = survivors;
    }

    _triggerBreach() {
      if (this.cyclesSinceClean <= this.p.consecutiveBreachMaxGapCycles) {
        this._consecutiveBreachCount = (this._consecutiveBreachCount || 0) + 1;
      } else this._consecutiveBreachCount = 1;
      let doorMsg = '';
      if (this._consecutiveBreachCount >= 2) {
        this._wearModule('门', '连续两次受创');
        this._consecutiveBreachCount = 0;
        doorMsg = '；门因连创磨损';
      }
      const beforeMain = this.wear['主窑'];
      this._wearModule('主窑', '受创');
      this.breachIncomeRemainingCycles = this.p.breachIncomeCycles;
      this.difficulty += 1;
      if (this.p.breachGraceSeconds > 0) this.graceRemaining = Math.max(this.graceRemaining || 0, this.p.breachGraceSeconds);
      this.runStats.breaches += 1;
      this.breachThisCycle = true;
      this.cyclesSinceClean = 0;
      if (this.p.autoRetireDifficulty > 0 && this.difficulty >= this.p.autoRetireDifficulty) this._pendingNewRun = true;
      this.addLog('基地受创（难度 ' + this.difficulty + '，血量 ' + this.difficultyHpMul.toFixed(2) + ' 倍）：' +
        (this.wear['主窑'] > beforeMain ? '主窑掉一档' : '主窑已最差档未再掉') +
        '，接下来 ' + this.p.breachIncomeCycles + ' 个周期收入 ' + Math.round(this.p.breachIncomeMul * 100) + '%' + doorMsg, '受创');
    }

    _wearModule(name, reason) {
      if (this.runWear[name] < 3) this.runWear[name] += 1;
      if (this.wear[name] < 3) {
        this.wear[name] += 1;
        this.addLog(name + '磨损变为「' + WEAR_TIERS[this.wear[name]] + '」(' + reason + ')' + (this.wear[name] === 3 ? '，触发最差档效果' : ''), '磨损');
        this.savePersist();
      }
    }

    grantRepairPoints(n, reason) {
      const before = this.repairPoints;
      const total = this.repairPoints + (this._nightTempRepair || 0);
      const allowed = Math.max(0, Math.min(n, this.p.maxRepairPoints - total));
      this.repairPoints += allowed;
      const got = allowed;
      if (got > 0) this.addLog('获得 ' + got + ' 修复点（' + reason + '）', '修复点');
      this.savePersist();
      return got;
    }

    getTotalRepairPoints() { return this.repairPoints + (this._nightTempRepair || 0); }

    buyRepairPoint() {
      if (this.getTotalRepairPoints() >= this.p.maxRepairPoints) return { ok: false, reason: '修复点已达上限 18' };
      if (this.gold < this.p.repairPointGoldCost) return { ok: false, reason: '金币不足' };
      this.gold -= this.p.repairPointGoldCost;
      this.grantRepairPoints(1, '金币购买');
      return { ok: true };
    }

    useRepairPoint(moduleName) {
      if (MODULES.indexOf(moduleName) < 0) return { ok: false, reason: '未知模块' };
      if (this.getTotalRepairPoints() < 1) return { ok: false, reason: '没有修复点' };
      if (this.wear[moduleName] <= 0) return { ok: false, reason: '该模块已是新档' };
      const before = this.wear[moduleName];
      this.wear[moduleName] = before - 1;
      if (before === 3 && this.runWear[moduleName] >= 3) this.runWear[moduleName] = 2;
      if ((this._nightTempRepair || 0) > 0) this._nightTempRepair -= 1;
      else this.repairPoints -= 1;
      this.addLog('修复点修 ' + moduleName + '：' + WEAR_TIERS[before] + '→' + WEAR_TIERS[this.wear[moduleName]] +
        (before === 3 ? '，5% 负面效果已消除' : '，仅外观改善无数值变化'), '修复点');
      this.savePersist();
      return { ok: true, effectChanged: before === 3 };
    }

    // ---------- 塔与战斗 ----------
    slotPositions(w = 640, h = 420) {
      const baseSlots = [[0.16, 0.34], [0.33, 0.11], [0.62, 0.28], [0.60, 0.47], [0.12, 0.52], [0.33, 0.70], [0.55, 0.91], [0.78, 0.62]];
      return baseSlots.slice(0, this.p.maxSlots).map((s, i) => ({ index: i, x: s[0] * w, y: s[1] * h, nx: s[0], ny: s[1] }));
    }

    towerStats(base, branch, level, artifactIds = [], fused = false, pairIds = []) {
      const b = this.p.towerBase[base], m = this.p.branchMul[branch];
      let dmg = b.dmg * m.dmg * Math.pow(this.p.upgradeMul, level - 1);
      let rate = b.rate * m.rate, range = b.range * m.range, pen = b.pen * m.penMul + (m.penAdd || 0);
      let splash = (b.splash || 0) * (m.splashMul || 1) + (m.splashAdd || 0);
      const entries = artifactIds.map(id => ({ id, mul: 1 })).concat(pairIds.map(id => ({ id, mul: this.p.pairBonusMul })));
      entries.sort((x, y) => x.id - y.id);
      for (const en of entries) {
        const def = this.artifactDefs.find(a => a.id === en.id);
        if (!def) continue;
        if (def.dimKey === 'pen') pen += (pen * this.p.artifactStatBonus + 4) * en.mul;
        else if (def.dimKey === 'rangeMul') range *= (1 + this.p.artifactStatBonus * en.mul);
        else if (def.dimKey === 'rateMul') rate *= (1 + this.p.artifactStatBonus * en.mul);
      }
      if (fused) dmg *= Math.pow(this.p.upgradeMul, this.p.fusionLevelBonus);
      return { dmg, rate, range, pen, splash };
    }

    buildTower(slotIndex, base, branch) {
      if (this.towers.length >= this.p.maxSlots) return { ok: false, reason: '塔位已满（塔位是稀缺资源）' };
      if (this.towers.some(t => t.slotIndex === slotIndex)) return { ok: false, reason: '该塔位已有塔' };
      if (C.BASE_TOWERS.indexOf(base) < 0 || C.BRANCHES.indexOf(branch) < 0) return { ok: false, reason: '未知塔型或分支' };
      const cost = this.p.towerBase[base].cost;
      if (this.gold < cost) return { ok: false, reason: '金币不足（需 ' + cost + '）' };
      this.gold -= cost;
      const t = { id: ++this._towerId, slotIndex, base, branch, level: 1, spent: cost, artifacts: [], pairs: [], fused: false, cooldown: 0 };
      this.towers.push(t);
      this.addLog('建塔：' + base + '·' + branch + '（分支锁定不可换），位置 ' + (slotIndex + 1), '建塔');
      return { ok: true, tower: t };
    }

    changeBranch(towerId, newBranch) { return { ok: false, reason: '分支锁定不可换（已定规则）' }; }

    sellTower(towerId) {
      const i = this.towers.findIndex(t => t.id === towerId);
      if (i < 0) return { ok: false, reason: '塔不存在' };
      const t = this.towers[i];
      const refund = Math.floor(t.spent * this.p.refundRate);
      this.gold += refund;
      for (const aid of t.artifacts) this.unmountedArtifacts.push(aid);
      for (const aid of (t.pairs || [])) { this.unmountedArtifacts.push(aid); this.unmountedArtifacts.push(aid); }
      this.towers.splice(i, 1);
      this.addLog('拆塔退款 ' + refund + '（60%）：' + t.base + '·' + t.branch + '，腾出塔位 ' + (t.slotIndex + 1), '换塔');
      return { ok: true, refund };
    }

    upgradeCost(t) { const expBase = this.p.upgradeCostExpBase || 1; return Math.round(this.p.towerBase[t.base].cost * this.p.upgradeCostMul * (expBase !== 1 ? Math.pow(expBase, t.level - 1) : t.level) * 0.8); }

    upgradeTower(towerId) {
      const t = this.towers.find(x => x.id === towerId);
      if (!t) return { ok: false, reason: '塔不存在' };
      if (t.level >= this.p.maxTowerLevel) return { ok: false, reason: '已达等级上限' };
      const cost = this.upgradeCost(t);
      if (this.gold < cost) return { ok: false, reason: '金币不足（需 ' + cost + '）' };
      this.gold -= cost;
      t.level += 1; t.spent += cost;
      return { ok: true, tower: t };
    }

    _updateTowers(dt) {
      const W = 640, H = 420;
      const slots = (this._bSlots && this._bSlotMax === this.p.maxSlots) ? this._bSlots : (this._bSlots = this.slotPositions(W, H), this._bSlotMax = this.p.maxSlots); // 内部只读坐标缓存（slotPositions 对象不被修改）
      const toRemove = this._toRemoveSet || (this._toRemoveSet = new Set());
      toRemove.clear(); // 复用 Set 免每步分配
      for (const t of this.towers) {
        t.cooldown -= dt;
        if (t.cooldown > 0) continue;
        const pos = slots[t.slotIndex];
        if (!pos) continue;
        const st = this.towerStats(t.base, t.branch, t.level, t.artifacts, t.fused, t.pairs || []);
        const inRange = [];
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          const ep = C.pointAtProgress(e.progress, W, H);
          const d = Math.hypot(ep.x - pos.x, ep.y - pos.y);
          if (d <= st.range) inRange.push({ e, ep, d });
        }
        if (inRange.length === 0) { t.cooldown = Math.max(0, t.cooldown); continue; }
        // 目标优先级：分支克制的强怪优先，其次离终点近，最后 id 小（确定性）
        const counterType = t.branch === '破甲' ? '护甲' : t.branch === '速射' ? '快速' : '分裂';
        inRange.sort((a, b) => {
          const ac = a.e.type === counterType ? 1 : 0, bc = b.e.type === counterType ? 1 : 0;
          if (ac !== bc) return bc - ac;
          if (Math.abs(a.e.progress - b.e.progress) > 1e-6) return b.e.progress - a.e.progress;
          return a.e.id - b.e.id;
        });
        const mainTarget = inRange[0];
        const hitOne = (e, mul) => {
          let eff = e.armor > 0 ? Math.min(1, st.pen / e.armor) * mul : mul;
          if (this.p.counterStrictness > 0) {
            const k = this.p.counterStrictness;
            const cs = this.p;
            let spec = 1;
            if (e.type === '护甲') spec = t.branch === '破甲' ? cs.counterBonusMul : cs.nonCounterMulArmor;
            else if (e.type === '快速') spec = t.branch === '速射' ? cs.counterBonusMul : cs.nonCounterMulFast;
            else if (e.type === '分裂') spec = t.branch === '群伤' ? cs.counterBonusMul : cs.nonCounterMulSplit;
            const blend = 1 + (spec - 1) * k;
            eff *= Math.max(0.02, blend);
          }
          const dmg = st.dmg * eff;
          e.hp -= dmg;
          if (e.hp <= 0 && !toRemove.has(e.id)) this._killEnemy(e, toRemove);
        };
        hitOne(mainTarget.e, 1);
        if (st.splash > 0) {
          const center = mainTarget.ep;
          for (const it of inRange) {
            if (it.e.id === mainTarget.e.id || it.e.hp <= 0) continue;
            if (Math.hypot(it.ep.x - center.x, it.ep.y - center.y) <= st.splash) hitOne(it.e, 0.8);
          }
        }
        t.cooldown = 1 / st.rate;
      }
      if (toRemove.size > 0) this.enemies = this.enemies.filter(e => !toRemove.has(e.id));
    }

    _killEnemy(e, toRemove) {
      toRemove.add(e.id);
      e.hp = 0;
      const gold = (e.armor > 0 || e.type === '快速' || e.type === '分裂' ? this.p.strongGold : this.p.smallGold) * this.incomeMul;
      this.gold += gold;
      this.runStats.kills += 1;
      this.runStats.incomeEarned += gold;
      if (e.type === '分裂') {
        // 死后分裂成 2 只小怪
        const childHp = this.p.enemyHpBase * this.difficultyHpMul * (this.cyclePowerMul || 1) * this.p.splitChildHpRatio;
        for (let i = 0; i < this.p.splitChildCount; i++) {
          const child = this._spawnEnemy('小怪', Math.max(0, e.progress - i * 0.004), childHp);
          child.isSplitChild = true;
        }
      }
    }
  }

  root.TDSimGame = Game;
  if (typeof module === 'object' && module.exports) module.exports = Game;
})(typeof self !== 'undefined' ? self : globalThis);
