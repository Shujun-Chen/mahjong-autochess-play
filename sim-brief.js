/* 简报层（方向调整阶段一步骤二）：纯逻辑，浏览器与 Node 共用。
   2026-12-26 用户拍板的节奏与形态：收工、回焦、夜间事件、出现新的常设指令建议时各出一条，另有每 30 现实分钟一条兜底摘要；
   每条简报是一段战况摘要，加至多 3 条要点，加可一键照办的建议。
   只读观察战况（在游戏实例上包一层计数，不改任何战斗规则与已定口径）；建议只切换开关，两项修复点开关默认开启、关闭后才提示。
   「简报」是用户用词；「常设指令」是描述用词，正式名称待用户定。 */
(function (root) {
  'use strict';
  const C = root.TDSimConst;
  const MODULES = C.MODULES;
  const FALLBACK_REAL_SEC = 30 * 60; // 兜底：每 30 现实分钟一条摘要
  const MAX_POINTS = 3;              // 摘要式：至多 3 条要点
  const KEEP = 30;                   // 保留最近 30 条
  const TRIGGERS = ['收工', '回焦', '夜间事件', '新建议', '兜底'];

  function fmtClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    return String(Math.floor(s / 3600)).padStart(2, '0') + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  function Briefing(game) {
    if (!game) throw new Error('game is required');
    if (game._simBriefInstance || (game.brief && game.brief._isBriefingInstance)) {
      throw new Error('Briefing already installed on this game');
    }
    Object.defineProperty(game, '_simBriefInstance', { value: true, enumerable: false, configurable: false });
    this.game = game;
    this._isBriefingInstance = true;
    this.list = [];
    this._nextId = 1;
    this.gameSec = 0;                       // 累计推进的游戏秒（含追平），timeGame 收工归零不能直接用
    this.realSec = game.realTime || 0;
    this.lastReal = this.realSec;
    this.disableFallback = false;
    this.lastGameSec = 0;
    this._seen = {};                        // 已提示过的建议：每条建议在照办前只提示一次
    this._snoozed = {};                     // 「暂不」的建议：条件消失或开关已开启时自动解除
    this._snoozeVer = 0;
    this.cnt = { breaches: 0, retires: 0, collapses: {}, artifacts: 0, pairs: 0, fusions: 0, nightGood: 0, nightBad: 0, nightWear: {} };
    this.mark = this._snapshot();           // 上一条简报时的计数快照
    this._install();
  }

  Briefing.prototype._snapshot = function () {
    const c = this.cnt;
    return { breaches: c.breaches, retires: c.retires, collapses: Object.assign({}, c.collapses), artifacts: c.artifacts, pairs: c.pairs, fusions: c.fusions, nightGood: c.nightGood, nightBad: c.nightBad, nightWear: Object.assign({}, c.nightWear) };
  };

  // 在实例上包一层只读计数（链式调用原函数，不改原函数的返回与副作用）
  Briefing.prototype._install = function () {
    const g = this.game, self = this;
    const oAG = g.advanceGame.bind(g);
    g.advanceGame = function (seconds) { const r = oAG(seconds); self.gameSec += seconds; return r; };
    const oB = g._triggerBreach.bind(g);
    g._triggerBreach = function () { oB(); self.cnt.breaches += 1; };
    const oW = g._wearModule.bind(g);
    g._wearModule = function (name, reason) {
      const before = this.runWear[name];
      const r = oW(name, reason);
      if (before < 3 && this.runWear[name] === 3) self.cnt.collapses[name] = (self.cnt.collapses[name] || 0) + 1;
      return r;
    };
    const oI = g._issueOneArtifact.bind(g);
    g._issueOneArtifact = function (source) { self.cnt.artifacts += 1; return oI(source); };
    const oP = g._placeOnTower.bind(g);
    g._placeOnTower = function (aid, target) { const r = oP(aid, target); if (r.ok && r.becamePair) self.cnt.pairs += 1; return r; };
    const oF = g._checkFusion.bind(g);
    g._checkFusion = function (t) { const was = t.fused; oF(t); if (t.fused && !was) self.cnt.fusions += 1; };
    const oR = g.retire.bind(g);
    g.retire = function (reason) { const r = oR(reason); self.cnt.retires += 1; self.emit('收工', { reason: reason || '收工' }); return r; };
    const oRes = g.resumeFromUnfocus.bind(g);
    g.resumeFromUnfocus = function () {
      const away = self.game.isUnfocused || (self.game.backlogGame || 0) > 0 || (self.game.pendingArtifacts || 0) > 0;
      const pending = self.game.pendingArtifacts || 0;
      const r = oRes();
      if (away) self.emit('回焦', { pending });
      return r;
    };
    const oN = g._drawNightEvent.bind(g);
    g._drawNightEvent = function () {
      const wear0 = MODULES.map(m => this.wear[m]), gold0 = this.gold, temp0 = this._nightTempRepair || 0, perm0 = this.permanentUnlocks.length;
      oN();
      if (this.permanentUnlocks.length > perm0 || (this._nightTempRepair || 0) > temp0 || this.gold > gold0) self.cnt.nightGood += 1;
      else {
        self.cnt.nightBad += 1;
        MODULES.forEach((m, i) => { if (this.wear[m] > wear0[i]) self.cnt.nightWear[m] = (self.cnt.nightWear[m] || 0) + (this.wear[m] - wear0[i]); });
      }
      const last = this.log.length ? this.log[this.log.length - 1] : null;
      self.emit('夜间事件', { text: last && last.kind === '夜间' ? last.text : '' });
    };
  };

  // 局内塌档且带数值效果的模块（栈道无数值效果；富余时粮仓塌档无意义），与自动修窑、修复点常设指令同口径
  Briefing.prototype.collapsedModules = function () {
    const g = this.game, rich = g.gold >= g.p.goldFullThreshold;
    return MODULES.filter(m => m !== '栈道' && g.runWear[m] >= 3 && !(rich && m === '粮仓'));
  };

  // 当前适用的建议：仅返回尚未开启且条件成立的开关建议（修复点花得出去、或金币已到自动买修复点的阈值）
  Briefing.prototype._pruneSnoozed = function () {
    let changed = false;
    for (const id of Object.keys(this._snoozed)) {
      if (this.isOn(id) || !this._conditionActive(id)) { delete this._snoozed[id]; delete this._seen[id]; changed = true; }
    }
    if (changed) this._snoozeVer++;
  };
  Briefing.prototype.suggestions = function () {
    this._pruneSnoozed();
    const g = this.game, out = [];
    if (g.getTotalRepairPoints() >= 1 && MODULES.some(m => m !== '栈道' && g.wear[m] === 3)) {
      out.push({ id: 'repairSpend', text: '开启：修复点按优先级自动花' });
    }
    if (g.gold >= g.p.richGoldThreshold) out.push({ id: 'repairBuy', text: '开启：富余时自动买修复点' });
    return out.filter(s => !this.isOn(s.id) && !this._snoozed[s.id]);
  };
  Briefing.prototype._conditionActive = function (id) {
    const g = this.game;
    if (id === 'repairSpend') return g.getTotalRepairPoints() >= 1 && MODULES.some(m => m !== '栈道' && g.wear[m] === 3);
    if (id === 'repairBuy') return g.gold >= g.p.richGoldThreshold;
    return false;
  };
  Briefing.prototype.snooze = function (id) {
    if (!this.suggestions().some(s => s.id === id)) return false;
    this._snoozed[id] = true;
    this._snoozeVer++;
    return true;
  };
  Briefing.prototype.getSnoozed = function () {
    this._pruneSnoozed();
    return Object.assign({}, this._snoozed);
  };
  Briefing.prototype.setSnoozed = function (obj) {
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      let changed = false;
      for (const k of Object.keys(obj)) {
        if (obj[k] === true && !this._snoozed[k]) { this._snoozed[k] = true; changed = true; }
      }
      if (changed) this._snoozeVer++;
    }
    return Object.keys(this._snoozed).length;
  };
  Briefing.prototype.getSnoozeVersion = function () { return this._snoozeVer; };
  Briefing.prototype.isOn = function (id) {
    return id === 'repairSpend' ? this.game.p.repairPointAutoSpend === 'priority' : id === 'repairBuy' ? !!this.game.p.autoBuyRepairPointWhenRich : false;
  };
  // 照办：打开对应开关（仅在尚未开启时切换），返回是否处于开启状态
  Briefing.prototype.apply = function (id) {
    if (!this.isOn(id) && (id === 'repairSpend' || id === 'repairBuy')) {
      if (id === 'repairSpend') this.game.p.repairPointAutoSpend = 'priority';
      else this.game.p.autoBuyRepairPointWhenRich = true;
    }
    delete this._seen[id];
    if (Object.prototype.hasOwnProperty.call(this._snoozed, id)) { delete this._snoozed[id]; this._snoozeVer++; }
    return this.isOn(id);
  };

  // 每个界面帧调用一次：看有没有新的建议要提示，以及兜底时间到没到
  Briefing.prototype.update = function () {
    this.realSec = this.game.realTime || 0;
    for (const s of this.suggestions()) {
      if (!this.isOn(s.id) && !this._seen[s.id]) { this._seen[s.id] = true; this.emit('新建议', { suggestionId: s.id }); break; }
    }
    if (!this.disableFallback && this.realSec - this.lastReal >= FALLBACK_REAL_SEC) this.emit('兜底');
  };

  Briefing.prototype._delta = function () {
    const d = {}, c = this.cnt, m = this.mark;
    for (const k of ['breaches', 'retires', 'artifacts', 'pairs', 'fusions', 'nightGood', 'nightBad']) d[k] = c[k] - m[k];
    d.collapses = {};
    for (const k of Object.keys(c.collapses)) d.collapses[k] = c.collapses[k] - (m.collapses[k] || 0);
    return d;
  };

  Briefing.prototype._summary = function (d, spanGameMin) {
    const g = this.game, parts = [];
    if (d.breaches) parts.push('受创 ' + d.breaches + ' 次');
    if (d.retires) parts.push('收工 ' + d.retires + ' 局');
    const collTotal = Object.values(d.collapses).reduce((a, b) => a + b, 0);
    if (collTotal) parts.push('模块掉到塌 ' + collTotal + ' 次（' + Object.entries(d.collapses).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(x => x[0] + ' ' + x[1]).join('、') + '）');
    const night = d.nightGood + d.nightBad;
    if (night) parts.push('夜间事件 ' + night + ' 条（坏 ' + d.nightBad + '、好 ' + d.nightGood + '）');
    if (d.artifacts) parts.push('构件到账 ' + d.artifacts + ' 张');
    if (d.pairs) parts.push('成对 ' + d.pairs + ' 次');
    if (d.fusions) parts.push('合体 ' + d.fusions + ' 次');
    return '过去 ' + Math.max(0, Math.round(spanGameMin)) + ' 游戏分钟：' + (parts.length ? parts.join('，') : '没有受创与收工') +
      '。现在难度 ' + g.difficulty + '/' + g.p.autoRetireDifficulty + '，金币 ' + Math.round(g.gold) + '，修复点 ' + g.getTotalRepairPoints() + ' 点，姿态 ' + g.strategy + (g.autoPilot ? '（托管中）' : '（手动）') + '。';
  };

  Briefing.prototype._points = function (trigger, extra) {
    const g = this.game, pts = [];
    if (trigger === '夜间事件' && extra.text) pts.push({ kind: '事件', text: extra.text });
    if (trigger === '回焦') pts.push({ kind: '回焦', text: '离开期间攒下 ' + (extra.pending || 0) + ' 张构件，已按规则结算（最多摊 3 张，其余折算金币）' });
    if (trigger === '收工') pts.push({ kind: '收工', text: '收工结算：修复点 +1（受上限 ' + g.p.maxRepairPoints + ' 约束），新一局开始' });
    if (trigger === '新建议') {
      const s = this.suggestions().find(x => x.id === extra.suggestionId);
      if (s) pts.push({ kind: '建议', text: '可以定一条规矩：' + s.text });
    }
    const prev = g.nextStrongPreview();
    pts.push({ kind: '预告', text: '下一只强怪：' + prev.type + '型，约 ' + Math.ceil(prev.inSeconds) + ' 秒后到，届时有 1 点操作储备可出手' });
    const collapsed = this.collapsedModules();
    if (collapsed.length) pts.push({ kind: '塌档', text: '当前带着塌档惩罚：' + collapsed.join('、') });
    const cand = typeof g._autoRepairPointCandidates === 'function' ? g._autoRepairPointCandidates() : [];
    if (cand.length) pts.push({ kind: '可修', text: '修复点可解除 ' + cand.join('、') + ' 的塌档效果（现有 ' + g.getTotalRepairPoints() + ' 点）' });
    if (g.gold >= g.p.goldFullThreshold) pts.push({ kind: '富余', text: '金币 ' + Math.round(g.gold) + ' 已过满仓线 ' + g.p.goldFullThreshold + '，粮仓在掉档' });
    if (g.p.artifactEnabled) {
      g.ensureArtifactDeck(g.artifactCursor + 1); // 牌序按局号与轮次固定，提前扩牌不吃战斗随机数
      const def = g.artifactCursor < g.artifactDeck.length ? g.artifactDefs.find(a => a.id === g.artifactDeck[g.artifactCursor]) : null;
      if (def) pts.push({ kind: '构件', text: '下一张构件 ' + def.name + '（' + def.dimLabel + '），还差 ' + Math.ceil(Math.max(0, g.p.artifactEveryCycles - (g._artifactCycleAcc || 0))) + ' 个呼吸周期' });
    }
    if (g.difficulty >= 9) pts.push({ kind: '临近收工', text: '难度 ' + g.difficulty + '/' + g.p.autoRetireDifficulty + '，再受创 ' + (g.p.autoRetireDifficulty - g.difficulty) + ' 次就收工' });
    return pts.slice(0, MAX_POINTS);
  };

  Briefing.prototype.emit = function (trigger, extra) {
    if (TRIGGERS.indexOf(trigger) < 0) trigger = '兜底';
    extra = extra || {};
    this.realSec = this.game.realTime || 0;
    if (trigger === '回焦' && this.list.length > 0) {
      const prev = this.list[this.list.length - 1];
      if ((prev.trigger === '兜底' || prev.trigger === '夜间事件') && this.realSec - prev.realAt <= 5) {
        const d = this._delta(), spanGameMin = (this.gameSec - this.lastGameSec) / 60;
        prev.points = this._points('回焦', extra).concat(prev.points).slice(0, MAX_POINTS);
        prev.alsoTrigger = prev.alsoTrigger ? prev.alsoTrigger + '+回焦' : '回焦';
        prev.suggestions = this.suggestions();
        const extraHead = this._summary(d, spanGameMin).split('。现在难度')[0]; const extraBody = extraHead.indexOf('：') >= 0 ? extraHead.slice(extraHead.indexOf('：') + 1) : extraHead; prev.summary = prev.summary + '［并条补充：' + extraBody + '］';
        prev.revision = (prev.revision || 1) + 1;
        prev.spanGameMin = Math.round((prev.spanGameMin || 0) + spanGameMin);
        this.mark = this._snapshot();
        this.lastGameSec = this.gameSec;
        this.lastReal = this.realSec;
        return prev;
      }
    }
    const d = this._delta(), spanGameMin = (this.gameSec - this.lastGameSec) / 60;
    const b = {
      id: this._nextId++, trigger, realAt: this.realSec, clock: fmtClock(this.realSec),
      revision: 1,
      spanGameMin: Math.round(spanGameMin), spanRealMin: Math.round((this.realSec - this.lastReal) / 60),
      summary: this._summary(d, spanGameMin), points: this._points(trigger, extra),
      suggestions: this.suggestions(), event: extra.text || '',
    };
    this.list.push(b);
    if (this.list.length > KEEP) this.list.shift();
    this.mark = this._snapshot();
    this.lastReal = this.realSec; this.lastGameSec = this.gameSec;
    return b;
  };

  Briefing.prototype.latest = function () { return this.list.length ? this.list[this.list.length - 1] : null; };
  // 折叠状态条用的单行要点
  Briefing.prototype.headline = function () {
    const b = this.latest();
    if (!b) return '简报：暂无（收工、回焦、夜间事件或有新建议时出第一条）';
    return '简报 ' + b.clock + '（' + b.trigger + (b.alsoTrigger ? '+' + b.alsoTrigger : '') + '）：' + (b.points[0] ? b.points[0].text : b.summary);
  };

  const B = { Briefing, FALLBACK_REAL_SEC, MAX_POINTS, KEEP, TRIGGERS };
  root.TDSimBrief = B;
  if (typeof module === 'object' && module.exports) module.exports = B;
})(typeof self !== 'undefined' ? self : globalThis);
