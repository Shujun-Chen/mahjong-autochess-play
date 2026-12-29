/* 多防线战术沙盘纯逻辑控制器（实验层）：管理 N 条独立 Game/Briefing/Orders 实例、注意力倍率与可选共享修复点池 */
(function (root) {
  'use strict';
  if (!root.TDSimConst && typeof require === 'function') require('./sim-const.js');
  if ((!root.TDSimGame || typeof root.TDSimGame.prototype.runAutoDecision !== 'function') && typeof require === 'function') require('./sim-actions.js');
  if (!root.TDSimBrief && typeof require === 'function') require('./sim-brief.js');
  if (!root.TDSimOrders && typeof require === 'function') require('./sim-orders.js');
  const C = root.TDSimConst;
  const Game = root.TDSimGame;
  const Briefing = root.TDSimBrief.Briefing;
  const Orders = root.TDSimOrders.Orders;

  const DEFAULT_DESK_CONFIG = Object.freeze({
    lineCount: 3,
    baseSeed: 20261226,
    // 多线沙盘注意力分配实验参数：非关注线游戏推进倍率（定案默认 0.5）
    unattendedTimeScale: 0.5,
    sharedRepairPool: false,
  });

  const MAX_FEED = 200;
  const BROADCAST_ACTIONS = ['修窑', '升塔', '换策略'];

  function clampLineCount(v, fallback) {
    const n = typeof v === 'number' ? v : Number(v);
    if (!isFinite(n)) return fallback;
    return Math.max(1, Math.min(6, Math.floor(n)));
  }

  function clampUnattended(v, fallback) {
    if (typeof v !== 'number' || !isFinite(v)) return fallback;
    return Math.max(0.05, Math.min(1, v));
  }

  function deepCopy(v) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(deepCopy);
    const out = {};
    for (const k of Object.keys(v)) out[k] = deepCopy(v[k]);
    return out;
  }

  class Desk {
    constructor(opts = {}) {
      opts = opts || {};
      this.persistStoreFactory = typeof opts.persistStoreFactory === 'function' ? opts.persistStoreFactory : null;
      this.onLineParamsChange = typeof opts.onLineParamsChange === 'function' ? opts.onLineParamsChange : null;
      this.autoPilot = opts.autoPilot !== undefined ? !!opts.autoPilot : true;
      this.lines = [];
      this.feed = [];
      this._feedMap = new Map();
      this._nextFeedSeq = 1;
      this._lineCfgMemory = {};
      this.globalFallback = false;
      this.globalFallbackAccRealSec = 0;
      this._globalFallbackCount = 0;
      this._initLines(opts);
    }

    _initLines(cfg) {
      cfg = cfg || {};
      this.lineCount = clampLineCount(cfg.lineCount, DEFAULT_DESK_CONFIG.lineCount);
      const bs = Number(cfg.baseSeed);
      this.baseSeed = isFinite(bs) ? bs : DEFAULT_DESK_CONFIG.baseSeed;
      // 记录比当前路数更长的预存路配置（曾配置过的非活跃路），切回该路数时按记忆恢复参数、姿态与自动指令配置
      if (!this._lineCfgMemory) this._lineCfgMemory = {};
      const storedLen = Math.max(
        Array.isArray(cfg.paramsByLine) ? cfg.paramsByLine.length : 0,
        Array.isArray(cfg.strategiesByLine) ? cfg.strategiesByLine.length : 0,
        Array.isArray(cfg.ordersConfigByLine) ? cfg.ordersConfigByLine.length : 0
      );
      for (let i = this.lineCount; i < storedLen; i++) {
        this._lineCfgMemory[String(i + 1)] = {
          params: Object.assign({}, C.DEFAULT_PARAMS, (cfg.paramsByLine && cfg.paramsByLine[i]) || {}),
          strategy: (cfg.strategiesByLine && cfg.strategiesByLine[i]) || '均衡',
          ordersConfig: cfg.ordersConfigByLine ? cfg.ordersConfigByLine[i] : undefined,
        };
      }
      this.unattendedTimeScale = clampUnattended(cfg.unattendedTimeScale, DEFAULT_DESK_CONFIG.unattendedTimeScale);
      this.sharedRepairPool = !!cfg.sharedRepairPool;
      this.globalFallback = cfg.globalFallback !== undefined ? !!cfg.globalFallback : !!this.globalFallback;
      this.globalFallbackAccRealSec = 0;
      this._globalFallbackCount = 0;
      this.preSharedRepairByLine = Array.isArray(cfg.preSharedRepairByLine)
        ? cfg.preSharedRepairByLine.slice()
        : (Array.isArray(this.preSharedRepairByLine) ? this.preSharedRepairByLine.slice() : null);
      if (cfg.autoPilot !== undefined) this.autoPilot = !!cfg.autoPilot;
      this.browserUnfocused = cfg.browserUnfocused !== undefined ? !!cfg.browserUnfocused : false;
      this.focusedLineId = cfg.focusedLineId !== undefined ? String(cfg.focusedLineId) : '1';

      this.lines = [];
      this.feed = [];
      this._feedMap = new Map();
      this._nextFeedSeq = 1;

      for (let i = 0; i < this.lineCount; i++) {
        const id = String(i + 1);
        const seed = this.baseSeed + i * 1000;
        const lineParams = Object.assign({}, C.DEFAULT_PARAMS, (Array.isArray(cfg.paramsByLine) && cfg.paramsByLine[i]) || {});
        const persistStore = this.persistStoreFactory ? this.persistStoreFactory(id, i) : null;
        const game = new Game({ seed, params: lineParams, persistStore });
        const strat = Array.isArray(cfg.strategiesByLine) ? cfg.strategiesByLine[i] : undefined;
        game.strategy = C.STRATEGIES.indexOf(strat) >= 0 ? strat : '均衡';
        game.autoPilot = this.autoPilot;

        const brief = new Briefing(game);
        brief.disableFallback = !!this.globalFallback;
        game.brief = brief;
        const orderCfg = Array.isArray(cfg.ordersConfigByLine) ? cfg.ordersConfigByLine[i] : undefined;
        const orders = new Orders(game, orderCfg || undefined);

        const line = {
          id, index: i, game, brief, orders,
          focused: id === this.focusedLineId,
          totalRealSec: 0, totalGameSec: 0, skippedBroadcasts: 0,
        };

        const origStepFixed = game._stepFixed.bind(game);
        game._stepFixed = (dt) => {
          origStepFixed(dt);
          line.totalGameSec += dt;
        };

        const origEmit = brief.emit.bind(brief);
        brief.emit = (trigger, extra) => {
          const b = origEmit(trigger, extra);
          if (b) {
            const existing = this._feedMap.get(b);
            if (existing) {
              existing.points = (b.points || []).map(p => Object.assign({}, p));
              existing.alsoTrigger = b.alsoTrigger || null;
              existing.summary = b.summary;
              existing.hasSuggestions = Array.isArray(b.suggestions) ? b.suggestions.length > 0 : false;
            } else {
              const entry = {
                id: b.id,
                trigger: b.trigger,
                alsoTrigger: b.alsoTrigger || null,
                realAt: b.realAt,
                clock: b.clock,
                summary: b.summary,
                points: (b.points || []).map(p => Object.assign({}, p)),
                hasSuggestions: Array.isArray(b.suggestions) ? b.suggestions.length > 0 : false,
                lineId: line.id,
                lineIndex: i,
                seq: this._nextFeedSeq++,
              };
              this._feedMap.set(b, entry);
              this.feed.push(entry);
              while (this.feed.length > MAX_FEED) {
                const removed = this.feed.shift();
                for (const [k, v] of this._feedMap) {
                  if (v === removed) { this._feedMap.delete(k); break; }
                }
              }
            }
          }
          return b;
        };

        this.lines.push(line);
      }

      if (!this.lines.some(l => l.id === this.focusedLineId)) this.focusedLineId = this.lines[0].id;
      for (const l of this.lines) l.focused = (l.id === this.focusedLineId);

      const maxRp = this.lines[0] ? this.lines[0].game.p.maxRepairPoints : 18;
      let sr;
      if (cfg.sharedRepairPoints !== undefined && cfg.sharedRepairPoints !== null && isFinite(Number(cfg.sharedRepairPoints))) sr = Number(cfg.sharedRepairPoints);
      else if (cfg.sharedRepair !== undefined && cfg.sharedRepair !== null && isFinite(Number(cfg.sharedRepair))) sr = Number(cfg.sharedRepair);
      else sr = this.lines[0] ? this.lines[0].game.repairPoints : 0;
      this.sharedRepair = Math.max(0, Math.min(maxRp, sr));
      if (this.sharedRepairPool) {
        // 补齐共享期间新增路的进入前余量（取刚从各路存档加载的独立值，避免切路数后退出共享把新增路清零）
        if (!Array.isArray(this.preSharedRepairByLine)) this.preSharedRepairByLine = [];
        for (let i = 0; i < this.lines.length; i++) {
          if (typeof this.preSharedRepairByLine[i] !== 'number' || !isFinite(this.preSharedRepairByLine[i])) this.preSharedRepairByLine[i] = this.lines[i].game.repairPoints;
        }
        for (const l of this.lines) l.game.repairPoints = this.sharedRepair;
      }
    }

    _notifyParams(line) {
      if (this.onLineParamsChange) this.onLineParamsChange(line);
    }

    _withSharedPool(line, fn) {
      if (!this.sharedRepairPool) return fn();
      for (const l of this.lines) l.game.repairPoints = this.sharedRepair;
      const r = fn();
      this.sharedRepair = Math.max(0, Math.min(line.game.p.maxRepairPoints, line.game.repairPoints));
      for (const l of this.lines) l.game.repairPoints = this.sharedRepair;
      return r;
    }

    _tickSlice(dt) {
      for (const line of this.lines) {
        const g = line.game;
        if (this.sharedRepairPool) g.repairPoints = this.sharedRepair;
        const stratBefore = g.strategy;
        if (this.browserUnfocused) {
          g.step(dt, { unfocused: true });
        } else {
          const scale = line.id === this.focusedLineId ? 1 : this.unattendedTimeScale;
          g.step(dt, { unfocused: false, gameTimeScale: scale });
        }
        if (this.sharedRepairPool) {
          this.sharedRepair = Math.max(0, Math.min(g.p.maxRepairPoints, g.repairPoints));
          for (const l of this.lines) l.game.repairPoints = this.sharedRepair;
        }
        line.brief.update();
        if (g.strategy !== stratBefore) this._notifyParams(line);
        line.totalRealSec += dt;
      }
      if (this.globalFallback) this.globalFallbackAccRealSec += dt;
    }

    setGlobalFallback(flag) {
      const next = !!flag;
      if (next && !this.globalFallback) this.globalFallbackAccRealSec = 0;
      this.globalFallback = next;
      for (const line of this.lines) line.brief.disableFallback = next;
      return this.globalFallback;
    }

    _emitGlobalFallback(coveredSec) {
      const spanMin = Math.max(1, Math.round((coveredSec || 1800) / 60));
      const first = this.lines[0];
      const realAt = first ? (first.game.realTime || 0) : 0;
      let clockSec = Math.max(0, Math.floor(realAt));
      const clock = String(Math.floor(clockSec / 3600)).padStart(2, '0') + ':' +
        String(Math.floor(clockSec / 60) % 60).padStart(2, '0') + ':' + String(clockSec % 60).padStart(2, '0');
      const summaries = [];
      let hottest = null;
      let rpTotal = 0;
      const collapsedLines = [];
      for (const line of this.lines) {
        const g = line.game;
        const idx = line.index + 1;
        const collapsed = line.brief.collapsedModules();
        summaries.push('第 ' + idx + ' 路难度 ' + g.difficulty + '/' + g.p.autoRetireDifficulty +
          '、姿态 ' + g.strategy + '、本局受创 ' + g.runStats.breaches + '、塌档惩罚 ' + collapsed.length + ' 项');
        if (!hottest || g.difficulty > hottest.game.difficulty) hottest = line;
        rpTotal += this.sharedRepairPool ? (g._nightTempRepair || 0) : g.getTotalRepairPoints();
        if (collapsed.length) collapsedLines.push('第 ' + idx + ' 路（' + collapsed.join('、') + '）');
      }
      const points = [];
      if (hottest) {
        const hg = hottest.game;
        const prev = hg.nextStrongPreview();
        points.push({ kind: '态势', text: '最需要关注：第 ' + (hottest.index + 1) + ' 路难度 ' + hg.difficulty + '/' +
          hg.p.autoRetireDifficulty + '，下一只强怪 ' + prev.type + ' 型约 ' + Math.ceil(prev.inSeconds) + ' 秒后' });
      }
      points.push({ kind: '塌档', text: collapsedLines.length ? '局内塌档路线：' + collapsedLines.join('；') : '各路当前均无有效局内塌档惩罚' });
      points.push({
        kind: '资源',
        text: (this.sharedRepairPool ? ('共享池修复点 ' + this.sharedRepair + ' 点（另各路临时点 ' + rpTotal + ' 点）') : ('修复点合计 ' + rpTotal + ' 点')) + '，金币按各路独立累积'
      });
      const b = {
        id: 1000000 + (++this._globalFallbackCount),
        global: true,
        lineId: 'all',
        lineIndex: -1,
        trigger: '兜底',
        alsoTrigger: null,
        realAt,
        clock,
        revision: 1,
        spanGameMin: 0,
        spanRealMin: spanMin,
        summary: '全桌 ' + spanMin + ' 分钟摘要：' + summaries.join('；'),
        points: points.slice(0, 3),
        suggestions: [],
        hasSuggestions: false,
      };
      // 直接写桌级 feed，不经单线 brief.emit，避免消耗该线 mark/lastGameSec；后续单线事件简报仍汇报完整增量
      this.feed.push(b);
      while (this.feed.length > MAX_FEED) {
        const removed = this.feed.shift();
        for (const [k, v] of this._feedMap) {
          if (v === removed) { this._feedMap.delete(k); break; }
        }
      }
      b.seq = this._nextFeedSeq++;
      return b;
    }

    tick(realSeconds, opts = {}) {
      if (!(realSeconds > 0)) return;
      opts = opts || {};
      if (opts.browserUnfocused !== undefined) this.setBrowserUnfocused(opts.browserUnfocused);
      let rem = realSeconds;
      while (rem > 1e-9) {
        const dt = Math.min(1, rem);
        this._tickSlice(dt);
        rem -= dt;
      }
      if (this.globalFallback) {
        const interval = (root.TDSimBrief && root.TDSimBrief.FALLBACK_REAL_SEC) || 1800;
        if (this.globalFallbackAccRealSec >= interval) {
          // 一次外部 tick（含回焦补时）最多出一条全桌摘要，避免补时成批刷屏稀释事件；余数留到下一周期
          const coveredSec = Math.floor(this.globalFallbackAccRealSec);
          this.globalFallbackAccRealSec -= Math.floor(this.globalFallbackAccRealSec / interval) * interval;
          this._emitGlobalFallback(coveredSec);
        }
      }
    }

    setFocusedLine(lineId) {
      const id = String(lineId);
      if (!this.lines.some(l => l.id === id)) return false;
      this.focusedLineId = id;
      for (const l of this.lines) l.focused = (l.id === id);
      return true;
    }

    setUnattendedTimeScale(s) {
      if (typeof s !== 'number' || !isFinite(s)) return false;
      this.unattendedTimeScale = Math.max(0.05, Math.min(1, s));
      return true;
    }

    enableSharedPool(initialPoints = 5) {
      if (this.sharedRepairPool) return false;
      const pre = this.lines.map(l => l.game.repairPoints);
      this.reset({ sharedRepairPool: true, sharedRepairPoints: initialPoints, preSharedRepairByLine: pre });
      this.preSharedRepairByLine = pre.slice();
      return true;
    }

    disableSharedPool() {
      if (!this.sharedRepairPool) return false;
      const pre = Array.isArray(this.preSharedRepairByLine) ? this.preSharedRepairByLine.slice() : null;
      this.reset({ sharedRepairPool: false });
      for (let i = 0; i < this.lines.length; i++) {
        const line = this.lines[i];
        const rp = pre && pre[i] !== undefined ? pre[i] : 0;
        line.game.repairPoints = Math.max(0, Math.min(line.game.p.maxRepairPoints, rp));
        line.game.savePersist();
      }
      // 不在当前 this.lines 的隐藏路（如 3→2 路后关池）：共享期间池值可能已写进其存档，这里按进入前余量写回
      if (pre && this.persistStoreFactory) {
        for (let i = this.lines.length; i < pre.length; i++) {
          if (!Number.isFinite(pre[i])) continue;
          let ps = null;
          try { ps = this.persistStoreFactory(String(i + 1), i); } catch (e) {}
          if (ps && typeof ps.load === 'function' && typeof ps.save === 'function') {
            const data = ps.load() || {};
            const maxRp = this.lines[0] ? this.lines[0].game.p.maxRepairPoints : 18;
            ps.save(Object.assign({}, data, { repairPoints: Math.max(0, Math.min(maxRp, pre[i])) }));
          }
        }
      }
      return true;
    }

    setBrowserUnfocused(flag) {
      const next = !!flag;
      if (this.browserUnfocused === next) { this.browserUnfocused = next; return 0; }
      if (next) { this.browserUnfocused = true; return 0; }
      let count = 0;
      for (const l of this.lines) { l.game.resumeFromUnfocus(); count++; }
      this.browserUnfocused = false;
      return count;
    }

    manualOperation(lineId, action, opts = {}) {
      const line = this.lines.find(l => l.id === String(lineId));
      if (!line) return { ok: false, reason: '线路不存在' };
      return this._withSharedPool(line, () => line.game.doOperation(action, opts || {}, true));
    }

    setLineStrategy(lineId, strategy) {
      return this.manualOperation(lineId, '换策略', { strategy });
    }

    broadcast(action, opts = {}) {
      if (BROADCAST_ACTIONS.indexOf(action) < 0) return { results: [], okCount: 0 };
      const results = [];
      let okCount = 0;
      for (const line of this.lines) {
        const r = this.manualOperation(line.id, action, action === '换策略' ? { strategy: opts.strategy } : {});
        const ok = !!(r && r.ok);
        if (ok) okCount++;
        else {
          line.skippedBroadcasts += 1;
          line.game.addLog('广播指令未执行：' + ((r && r.reason) || '条件不足'), '操作');
        }
        results.push({ lineId: line.id, ok, reason: (r && r.reason) || null });
      }
      return { results, okCount };
    }

    useRepairPoint(lineId, moduleName) {
      const line = this.lines.find(l => l.id === String(lineId));
      if (!line) return { ok: false, reason: '线路不存在' };
      return this._withSharedPool(line, () => line.game.useRepairPoint(moduleName));
    }

    buyRepairPoint(lineId) {
      const line = this.lines.find(l => l.id === String(lineId));
      if (!line) return { ok: false, reason: '线路不存在' };
      return this._withSharedPool(line, () => line.game.buyRepairPoint());
    }

    applyBriefSuggestion(lineId, suggestionId) {
      const line = this.lines.find(l => l.id === String(lineId));
      if (!line) return false;
      const ok = this._withSharedPool(line, () => line.brief.apply(suggestionId));
      if (ok) {
        if (this.sharedRepairPool) for (const l of this.lines) l.game.repairPoints = this.sharedRepair;
        this._notifyParams(line);
      }
      return !!ok;
    }

    snapshot() {
      const lines = this.lines.map(line => {
        const g = line.game;
        const cdNeed = g.effectiveCooldownSeconds();
        const latest = line.brief.latest();
        return {
          id: line.id,
          index: line.index,
          focused: line.focused,
          strategy: g.strategy,
          autoPilot: g.autoPilot,
          runNumber: g.runNumber,
          difficulty: g.difficulty,
          integrity: g.integrity,
          integrityMax: g.p.baseIntegrityMax,
          gold: g.gold,
          reserve: g.reserve,
          cooldownProgress: g.reserve >= g.p.maxReserve ? 1 : Math.min(1, g.cooldown / cdNeed),
          cdNeed,
          repairPoints: g.repairPoints,
          totalRepairPoints: g.getTotalRepairPoints(),
          towerCount: g.towers.length,
          breachesThisRun: g.runStats.breaches,
          totalRealSec: line.totalRealSec,
          totalGameSec: line.totalGameSec,
          skippedBroadcasts: line.skippedBroadcasts,
          wear: Object.assign({}, g.wear),
          runWear: Object.assign({}, g.runWear),
          latestBrief: latest ? deepCopy(latest) : null,
          suggestions: deepCopy(line.brief.suggestions()),
          orders: line.orders.cardStates(),
        };
      });
      return {
        lineCount: this.lineCount,
        focusedLineId: this.focusedLineId,
        unattendedTimeScale: this.unattendedTimeScale,
        sharedRepairPool: this.sharedRepairPool,
        globalFallback: this.globalFallback,
        sharedRepair: this.sharedRepair,
        browserUnfocused: this.browserUnfocused,
        lines,
      };
    }

    _rememberLineConfigs() {
      if (!this._lineCfgMemory) this._lineCfgMemory = {};
      for (const l of this.lines) {
        this._lineCfgMemory[l.id] = {
          params: Object.assign({}, l.game.p),
          strategy: l.game.strategy,
          ordersConfig: l.orders.config(),
        };
      }
    }

    getConfigSnapshot() {
      this._rememberLineConfigs();
      let outLen = this.lineCount;
      for (const k of Object.keys(this._lineCfgMemory)) {
        const n = Number(k);
        if (Number.isFinite(n) && n > outLen) outLen = n;
      }
      const paramsByLine = [];
      const strategiesByLine = [];
      const ordersConfigByLine = [];
      for (let i = 0; i < outLen; i++) {
        const mem = this._lineCfgMemory[String(i + 1)];
        const line = this.lines[i];
        paramsByLine.push(deepCopy(mem && mem.params ? mem.params : (line ? line.game.p : C.DEFAULT_PARAMS)));
        strategiesByLine.push(mem && mem.strategy ? mem.strategy : (line ? line.game.strategy : '均衡'));
        ordersConfigByLine.push(deepCopy(mem && mem.ordersConfig !== undefined ? mem.ordersConfig : (line ? line.orders.config() : undefined)));
      }
      return {
        lineCount: this.lineCount,
        baseSeed: this.baseSeed,
        unattendedTimeScale: this.unattendedTimeScale,
        sharedRepairPool: this.sharedRepairPool,
        globalFallback: this.globalFallback,
        sharedRepair: this.sharedRepair,
        preSharedRepairByLine: Array.isArray(this.preSharedRepairByLine) ? this.preSharedRepairByLine.slice() : null,
        focusedLineId: this.focusedLineId,
        paramsByLine,
        strategiesByLine,
        ordersConfigByLine,
      };
    }

    reset(cfgOverrides) {
      const base = this.getConfigSnapshot();
      base.autoPilot = this.autoPilot;
      base.browserUnfocused = this.browserUnfocused;
      const cfg = Object.assign({}, base, cfgOverrides || {});
      if (cfgOverrides && cfgOverrides.sharedRepairPoints !== undefined && cfgOverrides.sharedRepair === undefined) {
        cfg.sharedRepair = cfgOverrides.sharedRepairPoints;
      }
      this._initLines(cfg);
    }
  }

  const D = { Desk, DEFAULT_DESK_CONFIG };
  root.TDSimDesk = D;
  if (typeof module === 'object' && module.exports) module.exports = D;
})(typeof self !== 'undefined' ? self : globalThis);
