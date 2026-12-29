/* 操作、八桶学习层、叠层与夜间事件（扩展 TDSimGame.prototype） */
(function (root) {
  'use strict';
  if (!root.TDSimConst && typeof require === 'function') require('./sim-const.js');
  if (!root.TDSimGame && typeof require === 'function') require('./sim.js');
  const C = root.TDSimConst;
  const G = root.TDSimGame;
  if (!G) throw new Error('sim.js must load before sim-actions.js');
  const { MODULES, WEAR_TIERS, STRATEGIES } = C;

  G.prototype._drawNightEvent = function () {
    const np = this.p.nightProfile || 'default';
    if (np !== 'default' && C.NIGHT_PROFILES[np]) {
      const prof = C.NIGHT_PROFILES[np];
      this.nightEventsThisNight += 1;
      const r = this.rng();
      if (prof.rewardChance > 0 && r < prof.rewardChance) {
        const r2 = this.rng();
        if (r2 < prof.resourceShare) {
          if (this.rng() < 0.5) {
            this.gold += this.p.nightGoldReward;
            this.addLog('夜间意外奖励（本局）：金币 +' + this.p.nightGoldReward, '夜间');
          } else {
            const room = Math.max(0, this.p.maxRepairPoints - this.getTotalRepairPoints());
            const add = Math.min(this.p.nightRepairPointReward, room);
            if (add > 0) {
              this._nightTempRepair = (this._nightTempRepair || 0) + add;
              this.addLog('夜间意外奖励（本局）：临时修复点 +' + add + '（本局内有效，局终清空）', '夜间');
            } else {
              this.addLog('夜间意外奖励（本局）：修复点已达上限 ' + this.p.maxRepairPoints + '，本次临时修复点未发放', '夜间');
            }
          }
        } else {
          const label = '平行外观/选项占位 #' + (this.permanentUnlocks.length + 1);
          this.permanentUnlocks.push(label);
          this.savePersist();
          this.addLog('夜间意外奖励（永久）：' + label + '（平行解锁，不涨数值）', '夜间');
        }
        return;
      }
      if (prof.selfRepairChance > 0) {
        const candidates = MODULES.filter(m => this.wear[m] > 0);
        if (candidates.length > 0 && this.rng() < prof.selfRepairChance) {
          let best = candidates[0];
          for (const m of candidates) if (this.wear[m] > this.wear[best]) best = m;
          this.wear[best] -= 1;
          this.addLog('夜间休整（苦熬）：' + best + ' 外观恢复一档（跨局外观，本局数值不变）', '夜间');
          this.savePersist();
        } else {
          this.addLog('夜间休整（苦熬）：本次未命中休整或外观无磨损可修', '夜间');
        }
        return;
      }
      const candidates = MODULES.filter(m => this.wear[m] < 3);
      if (candidates.length > 0) {
        const m = candidates[Math.floor(this.rng() * candidates.length)];
        this._wearModule(m, '夜间坏事件');
        this.addLog('夜间坏事件痕迹确认：' + m + '掉档；金币与难度未受损', '夜间');
      } else {
        this.addLog('夜间坏事件：全部模块已最差档，无进一步磨损；难度不变', '夜间');
      }
      return;
    }
    this.nightEventsThisNight += 1;
    const r = this.rng();
    if (r < this.p.nightRewardChance) {
      const r2 = this.rng();
      if (r2 < this.p.nightResourceShare) {
        // 资源奖励：本局有效，局终清空（金币在下局 startNewRun 重置；修复点本局给的金币买走逻辑独立，按文档标「本局」文本）
        if (this.rng() < 0.5) {
          this.gold += this.p.nightGoldReward;
          this.addLog('夜间意外奖励（本局）：金币 +' + this.p.nightGoldReward, '夜间');
        } else {
          const room = Math.max(0, this.p.maxRepairPoints - this.getTotalRepairPoints());
          const add = Math.min(this.p.nightRepairPointReward, room);
          if (add > 0) {
            this._nightTempRepair = (this._nightTempRepair || 0) + add;
            this.addLog('夜间意外奖励（本局）：临时修复点 +' + add + '（本局内有效，局终清空）', '夜间');
          } else {
            this.addLog('夜间意外奖励（本局）：修复点已达上限 ' + this.p.maxRepairPoints + '，本次临时修复点未发放', '夜间');
          }
        }
      } else {
        // 永久奖励：平行内容或外观，跨局保留、不涨数值
        const label = '平行外观/选项占位 #' + (this.permanentUnlocks.length + 1);
        this.permanentUnlocks.push(label);
        this.savePersist();
        this.addLog('夜间意外奖励（永久）：' + label + '（平行解锁，不涨数值）', '夜间');
      }
    } else {
      // 坏事件：至少一块模块掉一档，不损失资源，不推高难度等级
      const candidates = MODULES.filter(m => this.wear[m] < 3);
      if (candidates.length > 0) {
        const m = candidates[Math.floor(this.rng() * candidates.length)];
        this._wearModule(m, '夜间坏事件');
        this.addLog('夜间坏事件痕迹确认：' + m + '掉档；金币与难度未受损', '夜间');
      } else {
        this.addLog('夜间坏事件：全部模块已最差档，无进一步磨损；难度不变', '夜间');
      }
    }
  };

  G.prototype._towerSlotCount = function (t) {
    return t.artifacts.length + (t.pairs ? t.pairs.length : 0);
  };

  G.prototype._checkFusion = function (t) {
    if (!t.pairs) t.pairs = [];
    const ids = t.artifacts.concat(t.pairs);
    const was = t.fused;
    t.fused = this.fusionPairs.some(pair => ids.indexOf(pair[0]) >= 0 && ids.indexOf(pair[1]) >= 0);
    if (t.fused && !was) {
      this.runStats.fusions += 1;
      const defNames = ids.map(id => this.artifactDefs.find(a => a.id === id).name + (t.pairs.indexOf(id) >= 0 ? '（对子）' : '')).join(' + ');
      this.addLog('塔位 ' + (t.slotIndex + 1) + ' 合体触发（' + defNames + '）：相当于再升 ' + this.p.fusionLevelBonus + ' 档（伤害约 ' + Math.pow(this.p.upgradeMul, this.p.fusionLevelBonus).toFixed(2) + ' 倍）', '叠层');
    }
  };

  G.prototype._placeOnTower = function (aid, target) {
    if (!target.pairs) target.pairs = [];
    if (target.pairs.indexOf(aid) >= 0) return { ok: false, reason: '该塔此构件已是「对子」（首版不再叠第 3 张）' };
    if (target.artifacts.indexOf(aid) >= 0) {
      target.artifacts = target.artifacts.filter(x => x !== aid);
      target.pairs.push(aid);
      this._checkFusion(target);
      return { ok: true, becamePair: true };
    }
    if (this._towerSlotCount(target) >= this.p.artifactMaxPerTower) return { ok: false, reason: '该塔槽位已满（' + this.p.artifactMaxPerTower + ' 格）' };
    target.artifacts.push(aid);
    this._checkFusion(target);
    return { ok: true, becamePair: false };
  };

  G.prototype._autoMountArtifact = function (aid) {
    if (this.towers.length === 0) return false;
    const maxPer = this.p.artifactMaxPerTower;
    const cands = [];
    for (const t of this.towers) {
      if (!t.pairs) t.pairs = [];
      if (t.pairs.indexOf(aid) >= 0) continue;
      const hasSingle = t.artifacts.indexOf(aid) >= 0;
      const slots = this._towerSlotCount(t);
      const ids = t.artifacts.concat(t.pairs);
      const wouldFuse = !t.fused && this.fusionPairs.some(pair => {
        if (pair.indexOf(aid) < 0) return false;
        const other = pair[0] === aid ? pair[1] : pair[0];
        return other !== aid && ids.indexOf(other) >= 0;
      });
      let priority = 0, sub = 0;
      if (!hasSingle && slots < maxPer && wouldFuse) priority = 3;
      else if (hasSingle) priority = 2;
      else if (slots < maxPer) { priority = 1; sub = t.level; }
      else continue;
      cands.push({ t, priority, sub });
    }
    if (cands.length === 0) return false;
    cands.sort((a, b) => b.priority - a.priority || a.sub - b.sub || a.t.slotIndex - b.t.slotIndex);
    const t = cands[0].t;
    const r = this._placeOnTower(aid, t);
    return r.ok ? { tower: t, becamePair: r.becamePair } : false;
  };

  G.prototype._issueOneArtifact = function (source) {
    this.ensureArtifactDeck(this.artifactCursor + 1);
    const aid = this.artifactDeck[this.artifactCursor++];
    const def = this.artifactDefs.find(a => a.id === aid);
    let where = '进入待挂载区';
    const mr = this.artifactAutoMount ? this._autoMountArtifact(aid) : false;
    if (mr) where = mr.becamePair ? '在塔位 ' + (mr.tower.slotIndex + 1) + ' 与同名合成「对子」' : '已自动挂载到塔位 ' + (mr.tower.slotIndex + 1);
    else this.unmountedArtifacts.push(aid);
    this.addLog('构件发放（' + source + '）：' + def.name + '，' + where, '叠层');
    this.uiEvents.push({ type: 'artifact', id: aid }); // 有界队列：上限 64 条
    if (this.uiEvents.length > 64) this.uiEvents.splice(0, this.uiEvents.length - 64);
  };

  G.prototype.manualMountArtifact = function (aid, towerId) {
    const target = this.towers.find(t => t.id === towerId);
    if (!target) return { ok: false, reason: '目标塔不存在' };
    const def = this.artifactDefs.find(a => a.id === aid);
    if (!def) return { ok: false, reason: '构件不存在' };
    if (!target.pairs) target.pairs = [];
    if (target.pairs.indexOf(aid) >= 0) return { ok: false, reason: '该塔此构件已是对子（首版不再叠第 3 张）' };
    const hasSingleOnTarget = target.artifacts.indexOf(aid) >= 0;
    if (!hasSingleOnTarget && this._towerSlotCount(target) >= this.p.artifactMaxPerTower) return { ok: false, reason: '该塔最多占 ' + this.p.artifactMaxPerTower + ' 个槽位（当前已满）' };

    const inUnmounted = this.unmountedArtifacts.indexOf(aid);
    let fromTower = null;
    if (inUnmounted < 0) {
      fromTower = this.towers.find(t => t.id !== target.id && t.artifacts.indexOf(aid) >= 0) || null;
      if (!fromTower) {
        if (this.towers.some(t => (t.pairs || []).indexOf(aid) >= 0)) return { ok: false, reason: '该构件在「对子」中；拆塔可返还为两张单件' };
        return { ok: false, reason: '该构件尚未发放或不存在' };
      }
    }
    if (fromTower === target) return { ok: false, reason: '该构件已在此塔上' };

    if (fromTower) fromTower.artifacts.splice(fromTower.artifacts.indexOf(aid), 1);
    else this.unmountedArtifacts.splice(inUnmounted, 1);

    const r = this._placeOnTower(aid, target);
    if (fromTower) this._checkFusion(fromTower);
    return { ok: true, tower: target, def, becamePair: r.becamePair };
  };

  G.prototype.bucketIndex = function () {
    const lowHp = this.integrity < this.p.baseIntegrityMax * (this.p.bucketLowHpRatio || 0.5) ? 4 : 0;
    const dense = this.enemies.length >= this.p.denseEnemyThreshold ? 2 : 0;
    let lowGold;
    if (this.p.bucketGoldMode === 'fixed') lowGold = this.gold < this.p.goldHighThreshold;
    else {
      // 相对口径：金币买不起一座标准塔（直射均价）就算“金少”
      lowGold = this.gold < this.p.towerBase['直射'].cost * 1.2;
    }
    return lowHp | dense | (lowGold ? 1 : 0);
  };

  G.prototype.bucketLabel = function (bIdx) {
    return (bIdx & 4 ? '血低' : '血高') + '·' + (bIdx & 2 ? '怪密' : '怪稀') + '·' + (bIdx & 1 ? '金少' : '金多');
  };

  G.prototype._recordLearning = function (entry) {
    const b = this.bucketIndex();
    this.bucketHits = this.bucketHits || new Array(8).fill(0);
    this.bucketHits[b] = (this.bucketHits[b] || 0) + 1;
    this.buckets[b].push({ action: entry.action, target: entry.target, label: entry.label });
    this.buckets[b] = this.buckets[b].slice(-3); // 保留最近 3 次
    this.savePersist();
  };

  G.prototype._kilnRepairTarget = function () {
    let bestM = null, bestV = 0;
    for (const m of MODULES) if (this.runWear[m] > bestV) { bestV = this.runWear[m]; bestM = m; }
    return bestM;
  };

  // 自动修窑（规则表与学习回放）的可落点：只看本局「塌」档且带数值惩罚的模块（栈道无数值效果不进候选）；
  // 金币在粮仓满仓阈值以上时不为粮仓修窑。手动修窑不受限。
  G.prototype._autoRepairTarget = function () {
    const skipGranary = this.gold >= this.p.goldFullThreshold;
    let best = null, bestV = 2; // 低于「塌」档（3）的不进候选
    for (const m of MODULES) {
      if (m === '栈道') continue;
      if (skipGranary && m === '粮仓') continue;
      if (this.runWear[m] > bestV) { bestV = this.runWear[m]; best = m; }
    }
    return best;
  };

  // 修复点常设指令（2026-12-27 用户拍板乙加转正，默认 priority）：
  // 候选 = 现在花 1 修复点就能解除局内塌档效果的模块：局内塌档、外观也在塌档（修复点只在外观为塌时连带降局内磨损）、手上有修复点；
  // 富余时不修粮仓（塌档惩罚只是收入减 5%），栈道无数值效果不进候选。
  G.prototype._autoRepairPointCandidates = function () {
    if (this.getTotalRepairPoints() < 1) return [];
    const rich = this.gold >= this.p.goldFullThreshold;
    return C.REPAIR_POINT_AUTO_ORDER.filter(m => this.runWear[m] >= 3 && this.wear[m] === 3 && !(rich && m === '粮仓'));
  };
  G.prototype.autoSpendRepairPoints = function () {
    if (this.p.repairPointAutoSpend !== 'priority') return 0;
    let spent = 0;
    for (const m of this._autoRepairPointCandidates()) {
      if (spent >= C.REPAIR_POINT_AUTO_MAX) break;
      if (this.useRepairPoint(m).ok) spent += 1;
    }
    return spent;
  };

  G.prototype._pickUpgradeTarget = function () {
    const up = this.towers.filter(t => t.level < this.p.maxTowerLevel).sort((a, b) => a.level - b.level || this.upgradeCost(a) - this.upgradeCost(b) || a.slotIndex - b.slotIndex);
    for (const t of up) if (this.gold >= this.upgradeCost(t)) return t;
    return null;
  };

  G.prototype._buildTargetCount = function (s) {
    return s === '均衡' ? 5 : 6;
  };

  G.prototype._shouldBuildNew = function (forceFirst = false, strategy) {
    const strat = strategy || this.strategy;
    if (this.towers.length >= this.p.maxSlots) return false;
    if (this.towers.length < 2) return this.gold >= Math.min(this.p.towerBase['直射'].cost, this.p.towerBase['连射'].cost);
    if (this.towers.length === 0 || forceFirst) {
      return this.gold >= Math.min(this.p.towerBase['直射'].cost, this.p.towerBase['连射'].cost);
    }
    const want = this._buildTargetCount(strat);
    const reserveGoldForRepair = strat === '保守' ? 60 : strat === '均衡' ? 30 : 0;
    if (this.towers.length < want && this.gold >= 65 + reserveGoldForRepair * 0.5) return true;
    if (this.gold >= 200 && this.towers.length < this.p.maxSlots) return true;
    return false;
  };

  G.prototype._pickNewTowerPlan = function () {
    const usedSlots = new Set(this.towers.map(t => t.slotIndex));
    let slot = -1;
    for (let i = 0; i < this.p.maxSlots; i++) if (!usedSlots.has(i)) { slot = i; break; }
    if (slot < 0) return null;
    const countsB = { '破甲': 0, '速射': 0, '群伤': 0 }, countsT = { '直射': 0, '连射': 0, '溅射': 0 };
    for (const t of this.towers) { countsB[t.branch]++; countsT[t.base]++; }
    const branches = C.BRANCHES.slice().sort((x, y) => countsB[x] - countsB[y] || C.BRANCHES.indexOf(x) - C.BRANCHES.indexOf(y));
    const bases = C.BASE_TOWERS.slice().sort((x, y) => countsT[x] - countsT[y] || C.BASE_TOWERS.indexOf(x) - C.BASE_TOWERS.indexOf(y));
    for (const br of branches) for (const bs of bases) {
      if (this.gold >= this.p.towerBase[bs].cost) return { slotIndex: slot, base: bs, branch: br };
    }
    return null;
  };

  G.prototype.ruleDecision = function (strategy) {
    const s = strategy || this.strategy;
    const canBasic = this.gold >= Math.min(this.p.towerBase['直射'].cost, this.p.towerBase['连射'].cost);
    if (this.towers.length < 2 && canBasic) return { action: '升塔', opts: { buildNew: true } };
    const upT = this._pickUpgradeTarget();
    const canRepairGold = this.gold >= this.p.repairKilnGoldCost;
    const canBuild = this._shouldBuildNew(false, s);
    const canUpgrade = !!upT;
    // 已定：修窑只处理本局数值磨损（runWear）的塌档 5% 惩罚，不为裂档或跨局纯外观耗储备与金币；富余时不为粮仓修窑
    const criticalWear = !!this._autoRepairTarget();
    if (s === '保守') {
      // 保守先修窑：任何塔数下塌档都立即修；非修窑时优先补塔至 6 座，再精升已有塔，最后补末位
      if (criticalWear && canRepairGold) return { action: '修窑' };
      if (canBuild && this.towers.length < 6) return { action: '升塔', opts: { buildNew: true } };
      if (canUpgrade) return { action: '升塔', opts: { towerId: upT.id } };
      if (canBuild) return { action: '升塔', opts: { buildNew: true } };
      return { action: '不做' };
    }
    if (s === '贪') {
      if (canBuild || canUpgrade) return { action: '升塔' };
      if (criticalWear && canRepairGold) return { action: '修窑' };
      return { action: '不做' };
    }
    // 均衡按缺口补：未达目标塔数（5）先补塔位缺口（≥4 座有塌档先修），再修窑、再按塔位与等级缺口补
    const targetN = this._buildTargetCount('均衡');
    if (canBuild && this.towers.length < targetN && !(criticalWear && canRepairGold && this.towers.length >= 4)) return { action: '升塔', opts: { buildNew: true } };
    if (criticalWear && canRepairGold) return { action: '修窑' };
    if (canBuild) return { action: '升塔', opts: { buildNew: true } };
    if (canUpgrade) return { action: '升塔', opts: { towerId: upT.id } };
    return { action: '不做' };
  };

  G.prototype.doOperation = function (action, opts = {}, byManual = true) {
    if (C.ACTIONS.indexOf(action) < 0) return { ok: false, reason: '未知操作' };
    if (this.reserve < 1) return { ok: false, reason: '操作储备不足' };
    const reserveBefore = this.reserve;
    this.reserve -= 1;

    let result = { ok: true }, learn = null;
    if (action === '修窑') {
      const targetM = this._kilnRepairTarget();
      if (this.gold < this.p.repairKilnGoldCost) result = { ok: false, reason: '修窑金币不足' };
      else {
        this.gold -= this.p.repairKilnGoldCost;
        if (targetM) {
          if (this.p.repairKilnClearsRunWear) {
            // 实验旋钮（三档定位候选，未拍板，默认关闭）：修窑把本局磨损清零
            this.runWear[targetM] = 0;
            result.note = '修窑（实验：清到新）：' + targetM + ' 本局磨损清零（跨局外观不变）';
          } else {
            this.runWear[targetM] -= 1;
            result.note = '修窑：' + targetM + ' 本局磨损降一档至「' + WEAR_TIERS[this.runWear[targetM]] + '」（跨局外观不变）';
          }
        } else {
          this.integrity = this.p.baseIntegrityMax;
          result.note = '修窑：本局无磨损惩罚，外墙耐久已补满（跨局外观不变）';
        }
        this.addLog(result.note, '操作');
        this.savePersist();
        learn = { action: '修窑', target: null, label: '修窑' };
      }
    } else if (action === '升塔') {
      let t = opts.towerId ? this.towers.find(x => x.id === opts.towerId) : null;
      const buildNew = !t && (opts.buildNew !== undefined ? !!opts.buildNew : this._shouldBuildNew(opts.buildFirst === true));
      if (buildNew) {
        const plan = this._pickNewTowerPlan();
        const b = plan ? this.buildTower(plan.slotIndex, plan.base, plan.branch) : { ok: false, reason: '无可用塔位或金币' };
        if (!b.ok) result = { ok: false, reason: b.reason };
        else result.note = '升塔操作·补塔位（实验口径）：' + b.tower.base + '·' + b.tower.branch + ' 于塔位 ' + (b.tower.slotIndex + 1);
      } else {
        if (!t) t = this._pickUpgradeTarget();
        if (!t) result = { ok: false, reason: '无可升级塔或金币不足' };
        else {
          const r = this.upgradeTower(t.id);
          if (!r.ok) result = r;
          else result.note = '升塔：' + t.base + '·' + t.branch + ' 升至 Lv.' + t.level;
        }
      }
      if (result.ok) { this.addLog(result.note, '操作'); learn = { action: '升塔', target: null, label: '升塔' }; }
    } else if (action === '换策略') {
      const s = opts.strategy;
      if (STRATEGIES.indexOf(s) < 0) result = { ok: false, reason: '策略须为保守/均衡/贪' };
      else if (s === this.strategy) result = { ok: false, reason: '已是当前策略，无需切换' };
      else {
        this.strategy = s;
        result.note = '换策略到' + s;
        this.addLog('换策略到' + s, '操作');
        learn = { action: '换策略', target: s, label: '换策略到' + s };
      }
    } else if (action === '不做') {
      result.note = '选择什么都不做（也记入学习桶）';
      this.addLog(result.note, '操作');
      learn = { action: '不做', target: null, label: '什么都不做' };
    } else if (action === '挂构件') {
      const r = this.manualMountArtifact(opts.artifactId, opts.towerId);
      if (!r.ok) result = r;
      else {
        result.note = '挂载构件 ' + r.def.name + ' 到塔位 ' + (r.tower.slotIndex + 1) + (r.becamePair ? '：合成「对子」（占 1 槽）' : '');
        this.addLog(result.note, '操作');
        learn = { action: '挂构件', target: r.def.name + '@塔位' + (r.tower.slotIndex + 1), label: '挂载构件 ' + r.def.name + ' 到塔位 ' + (r.tower.slotIndex + 1) };
      }
    }

    if (!result.ok) {
      this.reserve = reserveBefore; // 未执行成功回滚储备
      return result;
    }
    this.runStats.operations[action] += 1;
    if (byManual) { this.runStats.manualOps += 1; this._recordLearning(learn); }
    else this.runStats.autoOps += 1;
    return result;
  };

  G.prototype._resolveMountRecord = function (rec) {
    const target = String(rec && rec.target || '');
    const at = target.lastIndexOf('@塔位');
    if (at < 0) return null;
    const name = target.slice(0, at), slotNo = Number(target.slice(at + 3));
    const def = this.artifactDefs.find(a => a.name === name);
    const tower = isFinite(slotNo) ? this.towers.find(t => t.slotIndex === slotNo - 1) : null;
    if (!def || !tower) return null;
    return { artifactId: def.id, towerId: tower.id };
  };

  G.prototype.runAutoDecision = function () {
    const b = this.bucketIndex();
    const recs = this.buckets[b];
    let decision = null, source = '规则表';
    if (recs.length >= 3) {
      // 已定口径（2026-12-26 拍板）：「不做」记录只占名额、不参与多数决；窗口内全是不做时回退规则表，
      // 自动托管不能被不做的多数决锁在满桶态停摆
      const voters = recs.filter(r => r.action !== '不做');
      if (voters.length > 0) {
        // 最近 3 次取多数；平票时取最后出现的一条（确定性）
        const counts = {};
        let bestLabel = voters[voters.length - 1].label, bestN = -1;
        for (const r of voters) counts[r.label] = (counts[r.label] || 0) + 1;
        for (let i = voters.length - 1; i >= 0; i--) {
          const n = counts[voters[i].label];
          if (n > bestN) { bestN = n; bestLabel = voters[i].label; }
        }
        const chosen = voters.find(r => r.label === bestLabel) || voters[voters.length - 1];
        let opts = {};
        if (chosen.action === '换策略') opts = { strategy: chosen.target };
        else if (chosen.action === '挂构件') opts = this._resolveMountRecord(chosen) || {};
        decision = { action: chosen.action, opts };
        source = '学习层桶「' + this.bucketLabel(b) + '」';
      }
      // 学习层给出的操作条件不满足（含窗口内全是不做）时回退规则表，避免死等
      if (!decision || !this._canExecuteProbe(decision.action, decision.opts)) { decision = this.ruleDecision(); source = '规则表回退'; }
    } else {
      decision = this.ruleDecision();
    }
    decision = decision || { action: '不做', opts: {} };
    const opts = Object.assign({}, decision.opts || {});
    if (decision.action === '修窑' || decision.action === '升塔' || decision.action === '不做' || decision.action === '换策略' || decision.action === '挂构件') {
      // 自动托管的「不做」= 保留储备等待，不扣储备也不刷空操作（手动选不做才记学习桶）
      if (decision.action === '不做') return null;
      if (!this._canExecuteProbe(decision.action, opts)) return null;
      const res = this.doOperation(decision.action, opts, false);
      if (res.ok) this.addLog('自动决策（' + source + '）：' + (res.note || '不做'), '自动');
      return res.ok ? res : null;
    }
    return null;
  };

  G.prototype._canExecuteProbe = function (action, opts = {}) {
    if (this.reserve < 1) return false;
    // 已定口径（2026-12-26 拍板）：修窑回放门槛与规则表一致——本局存在可修的「塌」档模块才放行，否则回退规则表
    if (action === '修窑') return this.gold >= this.p.repairKilnGoldCost && !!this._autoRepairTarget();
    if (action === '升塔') return this._shouldBuildNew(false) || !!this._pickUpgradeTarget();
    if (action === '换策略') return STRATEGIES.indexOf(opts.strategy) >= 0 && opts.strategy !== this.strategy;
    if (action === '挂构件') {
      const aid = opts.artifactId, tower = this.towers.find(t => t.id === opts.towerId);
      if (!this.p.artifactEnabled || aid === undefined || !tower) return false;
      if (this.unmountedArtifacts.indexOf(aid) < 0) return false;
      const pairs = tower.pairs || [];
      if (pairs.indexOf(aid) >= 0) return false;
      return tower.artifacts.indexOf(aid) >= 0 || this._towerSlotCount(tower) < this.p.artifactMaxPerTower;
    }
    if (action === '不做') return true;
    return false;
  };

  G.prototype.fastSimulate = function (realSeconds, opts = {}) {
    const unfocused = !!opts.unfocused;
    const stepReal = opts.stepReal || 0.25;
    const t0 = Date.now();
    let n = 0;
    const totalSteps = Math.ceil(realSeconds / stepReal);
    for (let i = 0; i < totalSteps; i++) this.step(stepReal, { unfocused });
    return { steps: totalSteps, ms: Date.now() - t0 };
  };

  G.prototype.getSummary = function () {
    const L = this.currentCycleSeconds(), cdNeed = this.effectiveCooldownSeconds();
    const prev = this.nextStrongPreview();
    const nextArtInCycles = this.p.artifactEnabled ? Math.max(0, this.p.artifactEveryCycles - (this._artifactCycleAcc || 0)) : 0;
    const bIdx = this.bucketIndex(), rs = this.runStats;
    const runStatsCopy = {
      breaches: rs.breaches, kills: rs.kills, leaks: rs.leaks, incomeEarned: rs.incomeEarned, fusions: rs.fusions,
      operations: Object.assign({}, rs.operations), autoOps: rs.autoOps, manualOps: rs.manualOps
    };
    return {
      runNumber: this.runNumber,
      timeGame: this.timeGame, gameClock: this.formatClock(this.timeGame),
      runMinutes: this.runElapsedGame / 60,
      cycleNumber: this.cycleIndex + 1, cyclePhase: Math.min(1, this.cycleElapsed / L), cycleSecondsEffective: L,
      difficulty: this.difficulty, hpMul: this.difficultyHpMul,
      integrity: this.integrity, integrityMax: this.p.baseIntegrityMax,
      gold: this.gold, incomeMul: this.incomeMul, incomeRecoverCyclesLeft: this.breachIncomeRemainingCycles,
      enemySpeedMul: this.enemySpeedMul, cdNeed,
      reserve: this.reserve, cooldownProgress: this.reserve >= this.p.maxReserve ? 1 : Math.min(1, this.cooldown / cdNeed),
      nextStrongType: prev.type, nextStrongIn: prev.inSeconds,
      strategy: this.strategy, autoPilot: this.autoPilot,
      towerCount: this.towers.length, maxSlots: this.p.maxSlots,
      enemyCount: this.enemies.length,
      repairPoints: this.repairPoints,
      bucketIndex: bIdx, bucketLabel: this.bucketLabel(bIdx),
      nightCount: this.nightEventsThisNight, nightTimerMin: (this._nightTimerReal || 0) / 60,
      artifactCursor: this.artifactCursor, artifactTotal: this.artifactDeck.length,
      pairCount: this.towers.reduce((a, t) => a + (t.pairs ? t.pairs.length : 0), 0),
      nextArtifactInCycles: nextArtInCycles, pendingArtifacts: this.pendingArtifacts,
      backlogGame: this.backlogGame, catchingUp: !!this.catchup,
      wear: Object.assign({}, this.wear),
      runStats: runStatsCopy
    };
  };

  root.TDSim = { Game: G, consts: C };
  if (typeof module === 'object' && module.exports) module.exports = root.TDSim;
})(typeof self !== 'undefined' ? self : globalThis);
