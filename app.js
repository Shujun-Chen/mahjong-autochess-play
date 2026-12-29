/* 页面交互与实时驱动 */
(function () {
  'use strict';
  const C = window.TDSim.consts;
  const LS_PARAMS = 'td-web-proto-params-v7';
  const LS_STORE = 'td-web-proto-store-v2';
  const LS_ORDERS = 'td-web-proto-orders-v1';
  const LS_BRIEF_SNOOZE = 'td-web-proto-brief-snooze-v1';
  const ORDER_CARD_IDS = ['earlyGreedy', 'strongReserve', 'upgradeBeforeRepair'];

  function safeLoad(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function safeSave(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function defaultOrdersConfig() {
    const d = window.TDSimOrders.DEFAULT_ORDER_CONFIG;
    return { enabled: Object.assign({}, d.enabled), strongReserveSeconds: d.strongReserveSeconds };
  }

  function loadOrdersConfig() {
    const raw = safeLoad(LS_ORDERS);
    const cfg = defaultOrdersConfig();
    if (raw === null || raw === undefined) return cfg;
    if (typeof raw !== 'object' || Array.isArray(raw)) return defaultOrdersConfig();
    if (raw.enabled !== undefined) {
      if (!raw.enabled || typeof raw.enabled !== 'object' || Array.isArray(raw.enabled)) return defaultOrdersConfig();
      for (const id of ORDER_CARD_IDS) {
        if (raw.enabled[id] !== undefined) {
          if (typeof raw.enabled[id] !== 'boolean') return defaultOrdersConfig();
          cfg.enabled[id] = raw.enabled[id];
        }
      }
    }
    if (raw.strongReserveSeconds !== undefined) {
      if (typeof raw.strongReserveSeconds !== 'number' || !isFinite(raw.strongReserveSeconds)) return defaultOrdersConfig();
      cfg.strongReserveSeconds = Math.max(0, Math.min(60, raw.strongReserveSeconds));
    }
    cfg.enabled.upgradeBeforeRepair = false;
    return cfg;
  }

  function mountOrders(targetGame, cfg) {
    if (targetGame.orders) return targetGame.orders;
    cfg = Object.assign({}, cfg, { enabled: Object.assign({}, cfg && cfg.enabled, { upgradeBeforeRepair: false }) });
    targetGame.orders = new window.TDSimOrders.Orders(targetGame, cfg);
    return targetGame.orders;
  }

  let lastBriefSnoozeJson = '{}';
  function loadBriefSnoozedObj() { return safeLoad(LS_BRIEF_SNOOZE); }
  function loadBriefSnoozed() {
    game.brief.setSnoozed(loadBriefSnoozedObj());
    lastBriefSnoozeJson = JSON.stringify(game.brief.getSnoozed());
  }
  function saveBriefSnoozedIfChanged() {
    if (!game.brief || typeof game.brief.getSnoozed !== 'function') return;
    const cur = game.brief.getSnoozed();
    const snap = JSON.stringify(cur);
    if (snap !== lastBriefSnoozeJson) {
      lastBriefSnoozeJson = snap;
      safeSave(LS_BRIEF_SNOOZE, cur);
    }
  }

  let ordersConfig = loadOrdersConfig();

  const CURATED_PRESETS = {
    retireFast: { label: '较快收工·单局约46到67分钟', params: { upgradeMul: 1.08, upgradeCostMul: 1.0, upgradeCostExpBase: 1.42, maxTowerLevel: 20, smallGold: 9, strongGold: 36, goldFullThreshold: 800, powerCreepPerCycle: 0, spawnRateScale: 0.56, enemyHpBase: 135, strongHpMul: 9.1, integrityRegenPerSec: 0.013, smallLeakDamage: 1, baseIntegrityMax: 20, breachGraceSeconds: 120, counterStrictness: 1, autoRetireDifficulty: 12, repairPointEveryCleanCycles: 4, pairBonusMul: 1.8, artifactEveryCycles: 4, fusionLevelBonus: 4.5, counterBonusMul: 2.2, nonCounterMulArmor: 0.2, nonCounterMulFast: 0.35, nonCounterMulSplit: 0.45 } },
    retireSlow: { label: '慢呼吸收工·单局约65到75分钟', params: { upgradeMul: 1.08, upgradeCostMul: 1.0, upgradeCostExpBase: 1.42, maxTowerLevel: 20, smallGold: 9, strongGold: 36, goldFullThreshold: 800, powerCreepPerCycle: 0, spawnRateScale: 0.46, enemyHpBase: 128, strongHpMul: 9.1, integrityRegenPerSec: 0.013, smallLeakDamage: 1, baseIntegrityMax: 20, breachGraceSeconds: 120, counterStrictness: 1, autoRetireDifficulty: 12, repairPointEveryCleanCycles: 4, pairBonusMul: 1.8, artifactEveryCycles: 4, fusionLevelBonus: 4.5, counterBonusMul: 2.2, nonCounterMulArmor: 0.2, nonCounterMulFast: 0.35, nonCounterMulSplit: 0.45 } },
    slowLong: { label: '慢节奏长局·单局约68到82分钟', params: { upgradeMul: 1.08, upgradeCostMul: 1.0, upgradeCostExpBase: 1.42, maxTowerLevel: 20, smallGold: 9, strongGold: 36, goldFullThreshold: 800, powerCreepPerCycle: 0, spawnRateScale: 0.46, enemyHpBase: 135, strongHpMul: 9.1, integrityRegenPerSec: 0.018, smallLeakDamage: 1, baseIntegrityMax: 20, breachGraceSeconds: 120, counterStrictness: 1, autoRetireDifficulty: 12, repairPointEveryCleanCycles: 4, pairBonusMul: 1.8, artifactEveryCycles: 4, fusionLevelBonus: 4.5, counterBonusMul: 2.2, nonCounterMulArmor: 0.2, nonCounterMulFast: 0.35, nonCounterMulSplit: 0.45 } },
    labWinner: { label: '三档稳定·单局约57到72分钟', params: { upgradeMul: 1.08, upgradeCostMul: 1.0, upgradeCostExpBase: 1.42, maxTowerLevel: 20, smallGold: 9, strongGold: 36, goldFullThreshold: 800, powerCreepPerCycle: 0, spawnRateScale: 0.5, enemyHpBase: 135, strongHpMul: 9.1, integrityRegenPerSec: 0.013, smallLeakDamage: 1, baseIntegrityMax: 20, breachGraceSeconds: 120, counterStrictness: 1, autoRetireDifficulty: 12, repairPointEveryCleanCycles: 4, pairBonusMul: 1.8, artifactEveryCycles: 4, fusionLevelBonus: 4.5, counterBonusMul: 2.2, nonCounterMulArmor: 0.2, nonCounterMulFast: 0.35, nonCounterMulSplit: 0.45 } },
    cozy: { label: '低压陪伴·几乎不受创', params: { upgradeMul: 1.08, upgradeCostMul: 1.0, upgradeCostExpBase: 1.42, maxTowerLevel: 20, smallGold: 9, strongGold: 36, goldFullThreshold: 800, powerCreepPerCycle: 0, spawnRateScale: 0.4, enemyHpBase: 85, strongHpMul: 9.1, integrityRegenPerSec: 0.02, smallLeakDamage: 1, baseIntegrityMax: 20, breachGraceSeconds: 150, counterStrictness: 1, autoRetireDifficulty: 12, repairPointEveryCleanCycles: 4, pairBonusMul: 1.8, artifactEveryCycles: 4, fusionLevelBonus: 4.5 } }
  };
  const LEGACY_DEFAULTS = { upgradeMul: 1.25, upgradeCostMul: 1.5, upgradeCostExpBase: 1.0, maxTowerLevel: 8, smallGold: 7, strongGold: 32, goldFullThreshold: 420, powerCreepPerCycle: 0, breachGraceSeconds: 0, counterStrictness: 0, autoRetireDifficulty: 0, repairPointEveryCleanCycles: 0, enemyHpBase: 34, strongHpMul: 5.2, integrityRegenPerSec: 0.12, smallLeakDamage: 1, fusionLevelBonus: 1.5, pairBonusMul: 1.8, fusionClusterRatio: 0 };

  const savedParams = Object.assign({}, CURATED_PRESETS.labWinner.params, safeLoad(LS_PARAMS) || {});
  const persistStore = {
    load() { return safeLoad(LS_STORE); },
    save(d) { safeSave(LS_STORE, d); }
  };
  let game = new window.TDSim.Game({ seed: 20261226, params: savedParams, persistStore });
  game.brief = new window.TDSimBrief.Briefing(game); // 简报层：只读观察，挂在主游戏实例上（报告与实验室的临时实例不挂）
  loadBriefSnoozed();
  mountOrders(game, ordersConfig);
  let selectedSlot = 0;
  let speed = 1;
  let logRenderedTopId = -1;
  let lastTickReal = performance.now();
  let lastUiRender = 0;
  let wasUnfocused = false;
  let curveHistory = [];
  let lastCurveGameT = 0, lastCurveRun = game.runNumber;

  const $ = (id) => document.getElementById(id);
  const htmlCache = new WeakMap();
  // 只在 HTML 字符串变化时写 innerHTML 并返回 true；未变化时不触碰 DOM 节点（防抖动、保焦点、省解析与重排）
  function setHtml(el, html) {
    if (htmlCache.get(el) === html) return false;
    htmlCache.set(el, html);
    el.innerHTML = html;
    return true;
  }
  function toast(msg) {
    const el = $('hdrMode');
    el.textContent = msg;
    setTimeout(() => { if (el.textContent === msg) el.textContent = '实时运行'; }, 3500);
  }

  function isUnfocusedNow() { return document.hidden || !document.hasFocus(); }

  function doCatchupFast() {
    // 快进追平：按 0.1 真实秒步进直到追平完成（与实际回焦 200 倍速完全一致）
    let guard = 0;
    while (game.catchup && guard < 100) { game.step(0.1, { unfocused: false }); guard++; }
  }

  function handleFrameTime(realDt, unf) {
    const wasUnf = wasUnfocused;
    let focusedGapResume = false;
    // 单帧跨度大说明后台定时器被系统挂起或主线程卡顿：先统一补记未运行时段，再统一做一次回焦结算（避免二次 resume 覆盖 catchup 或漏算真实时间驱动）
    if (realDt > 2.0) {
      const lostReal = realDt - 1.0;
      if (unf || wasUnf) game.suspend(lostReal, { resumeImmediately: false });
      else {
        game.realTime = (game.realTime || 0) + lostReal;
        game._advanceRealDrivers(lostReal, false);
        game.backlogGame = (game.backlogGame || 0) + lostReal;
        focusedGapResume = true;
      }
    }
    if (unf) game.isUnfocused = true;
    else if (wasUnf || game.isUnfocused || focusedGapResume) game.resumeFromUnfocus();
    wasUnfocused = unf;
    if (realDt > 0) game.step(Math.min(realDt, 1.0) * speed, { unfocused: unf });
  }

  function tick() {
    const now = performance.now();
    const realDt = (now - lastTickReal) / 1000;
    lastTickReal = now;
    handleFrameTime(realDt, isUnfocusedNow());
    game.brief.update(); // 有新的常设指令建议、或兜底间隔到了，在这里出简报
    if (now - lastUiRender > 150) { renderAll(); lastUiRender = now; }
  }
  setInterval(tick, 100);

  function renderAll() {
    if (game.runNumber !== lastCurveRun || game.timeGame < lastCurveGameT) {
      curveHistory = []; lastCurveGameT = 0; lastCurveRun = game.runNumber;
    }
    if (game.timeGame - lastCurveGameT >= 2 || curveHistory.length === 0) {
      curveHistory.push({ d: game.difficulty, g: game.gold / 1000, e: game.enemies.length });
      if (curveHistory.length > 600) curveHistory.shift();
      lastCurveGameT = game.timeGame;
    }
    if (window.TDRender.drawCurves) window.TDRender.drawCurves($('curveCanvas'), curveHistory);
    const s = game.getSummary();
    window.TDRender.drawGame(game, $('gameCanvas'), selectedSlot);
    window.TDRender.drawStatusBar(game, $('statusCanvas'));

    $('hdrClock').textContent = '第 ' + s.runNumber + ' 局 · 游戏 ' + s.gameClock + ' · 第 ' + s.cycleNumber + ' 周期 · ' + (s.catchingUp ? '回焦追平中' : '正常') + (game.isUnfocused ? ' · 失焦1/4速' : '');

    const stats = [
      ['难度等级', s.difficulty + '（血量 ' + s.hpMul.toFixed(2) + 'x）'],
      ['金币', Math.round(s.gold) + '（收入 ' + Math.round(s.incomeMul * 100) + '%）'],
      ['基地耐久', Math.ceil(s.integrity) + '/' + s.integrityMax],
      ['塔位占用', s.towerCount + '/' + s.maxSlots + '（怪 ' + s.enemyCount + '）'],
      ['当前策略', s.strategy + (s.autoPilot ? '·托管' : '·手动')],
      ['修复点', s.repairPoints + (game._nightTempRepair ? '+' + game._nightTempRepair + '临时' : '') + '/' + game.p.maxRepairPoints],
      ['夜间事件', s.nightCount + '/6（失焦计时 ' + s.nightTimerMin.toFixed(1) + '分）'],
      ['本局受创', s.runStats.breaches + ' 次（漏 ' + s.runStats.leaks + ' 只）']
    ];
    setHtml($('topStats'), stats.map(x => '<div class="stat-box"><div class="k">' + x[0] + '</div><div class="v">' + x[1] + '</div></div>').join(''));

    const maxC = game.p.maxReserve;
    let cellsHtml = '';
    for (let i = 0; i < maxC; i++) cellsHtml += '<span class="cell ' + (i < s.reserve ? 'on' : '') + '"></span>';
    if (s.reserve > maxC) cellsHtml += '<span class="cell over"></span>';
    setHtml($('reserveCells'), cellsHtml);
    $('reserveText').textContent = s.reserve + ' 次（自然上限 ' + maxC + '，冷却周期 ' + s.cdNeed + 's）';
    $('cdBar').style.width = Math.round(s.cooldownProgress * 100) + '%';

    $('strongPrev').textContent = s.nextStrongType + '型 · ' + Math.ceil(s.nextStrongIn) + 's';
    $('strongNextInfo').textContent = '当前周期固定轮换顺序：护甲 → 快速 → 分裂（第1轮护甲）';
    document.querySelectorAll('.strat-btn').forEach(b => b.classList.toggle('active', b.dataset.strat === game.strategy));
    $('chkAuto').checked = game.autoPilot;
    $('chkAutoMount').checked = game.artifactAutoMount;

    const selTower = game.towers.find(t => t.slotIndex === selectedSlot);
    const selPairN = selTower && selTower.pairs ? selTower.pairs.length : 0;
    $('selInfo').textContent = selTower
      ? '选中塔位 ' + (selectedSlot + 1) + '：' + selTower.base + '·' + selTower.branch + ' Lv.' + selTower.level + '（分支锁定），槽位 ' + (selTower.artifacts.length + selPairN) + '/2（单件 ' + selTower.artifacts.length + '、对子 ' + selPairN + '）' + (selTower.fused ? '，已合体' : '')
      : '选中空塔位 ' + (selectedSlot + 1) + '（可建塔）';

    renderLogs();
    renderWearTab();
    renderGrowthTab();
    renderBrief();
    renderOrdersText();
  }

  function renderLogs() {
    const list = $('logList');
    const top = game.log.length ? game.log[game.log.length - 1].id : 0;
    if (top === logRenderedTopId) return;
    logRenderedTopId = top;
    const last = game.log.slice(-80).reverse();
    list.innerHTML = last.map(l => '<div class="log-item k-' + l.kind + '"><b>[' + game.formatClock(l.t) + ']</b>' + escapeHtml(l.text) + '</div>').join('');
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  // 简报面板：小窗形态 = 最新一条（战况摘要 + 至多 3 条要点 + 可照办的建议）；折叠条形态 = 一行要点
  function briefHtml(b) {
    const brief = game.brief;
    const head = '<div class="row-between"><b>' + escapeHtml(b.clock) + ' · ' + escapeHtml(b.trigger + (b.alsoTrigger ? '+' + b.alsoTrigger : '')) + '</b><span class="small">距上一条 ' + b.spanGameMin + ' 游戏分钟 / ' + b.spanRealMin + ' 现实分钟</span></div>';
    const pts = b.points.map(p => '<div>· <span class="small">[' + p.kind + ']</span> ' + escapeHtml(p.text) + '</div>').join('');
    const pending = brief.suggestions(); // 已照办、已暂不或条件已消失的建议不再挂按钮
    const sugs = pending.length
      ? '<div class="row" style="margin:6px 0 0">' + pending.map(s => '<button data-briefapply="' + s.id + '">照办：' + escapeHtml(s.text) + '</button><button data-briefsnooze="' + s.id + '">暂不</button>').join('') + '</div>'
      : '';
    return '<div class="item">' + head + '<div style="margin-top:4px">' + escapeHtml(b.summary) + '</div>' + pts + sugs + '</div>';
  }
  function renderBrief() {
    saveBriefSnoozedIfChanged();
    const brief = game.brief, latest = brief.latest();
    $('briefBar').textContent = brief.headline();
    // 只在内容或建议按钮状态变化时重画，避免每帧重建按钮吃掉点击
    const sig = latest ? latest.id + '|' + (latest.revision || 1) + '|' + brief.suggestions().map(s => s.id).join(',') : '0';
    if ($('briefLatest').dataset.sig !== sig) {
      $('briefLatest').dataset.sig = sig;
      $('briefLatest').innerHTML = latest ? briefHtml(latest) : '<div class="item muted">暂无简报：收工、回焦、夜间事件或有新建议时出第一条。</div>';
    }
    const list = $('briefList'), top = latest ? latest.id + '|' + (latest.revision || 1) + '|' + (latest.alsoTrigger || '') : '0';
    if (list.dataset.top === String(top)) return;
    list.dataset.top = String(top);
    list.innerHTML = brief.list.slice().reverse().map(b => '<div>#' + b.id + ' ' + b.clock + '（' + b.trigger + (b.alsoTrigger ? '+' + b.alsoTrigger : '') + '）' + escapeHtml(b.summary) + '</div>').join('');
  }

  const orderDomRefs = {};
  function buildOrdersPanel() {
    const list = $('ordersList');
    list.textContent = '';
    for (const meta of window.TDSimOrders.CARDS.filter(m => !m.hidden)) {
      const item = document.createElement('div');
      item.className = 'item';
      const head = document.createElement('div');
      head.className = 'row-between';
      const label = document.createElement('label');
      label.className = 'chk';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.dataset.ordercard = meta.id;
      const title = document.createElement('span');
      title.textContent = meta.label;
      label.append(cb, title);
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.dataset.orderreset = meta.id;
      reset.textContent = '重置本卡';
      head.append(label, reset);

      const desc = document.createElement('div');
      desc.className = 'small';
      desc.textContent = meta.description;
      const statusLine = document.createElement('div');
      const status = document.createElement('span');
      status.dataset.orderstatus = meta.id;
      statusLine.appendChild(status);
      const countLine = document.createElement('div');
      const count = document.createElement('span');
      count.dataset.ordercount = meta.id;
      countLine.appendChild(count);
      const lastLine = document.createElement('div');
      lastLine.className = 'small';
      const last = document.createElement('span');
      last.dataset.orderlast = meta.id;
      lastLine.appendChild(last);

      item.append(head, desc, statusLine, countLine, lastLine);
      list.appendChild(item);
      orderDomRefs[meta.id] = { cb, status, count, last };
    }
    $('orderHoldSec').value = String(game.orders.strongReserveSeconds);
    renderOrdersText();

    $('ordersList').onchange = (ev) => {
      const cb = ev.target.closest ? ev.target.closest('[data-ordercard]') : null;
      if (!cb) return;
      game.orders.setEnabled(cb.dataset.ordercard, cb.checked);
      ordersConfig = game.orders.config();
      safeSave(LS_ORDERS, ordersConfig);
      renderOrdersText();
    };
    $('orderHoldSec').onchange = (ev) => {
      game.orders.applyConfig({ strongReserveSeconds: Number(ev.target.value) });
      ev.target.value = String(game.orders.strongReserveSeconds);
      ordersConfig = game.orders.config();
      safeSave(LS_ORDERS, ordersConfig);
      renderOrdersText();
    };
    $('ordersList').onclick = (ev) => {
      const btn = ev.target.closest ? ev.target.closest('[data-orderreset]') : null;
      if (!btn) return;
      game.orders.resetCard(btn.dataset.orderreset);
      renderOrdersText();
    };
  }

  function renderOrdersText() {
    if (!game.orders) return;
    const hint = $('ordersAutoHint');
    if (hint) hint.textContent = game.autoPilot ? '自动托管：已开启（规则卡随托管评估，每 3 游戏秒至多一次）' : '自动托管：未开启（规则卡暂不执行；勾选下方「开启自动托管」后生效）';
    for (const s of game.orders.cardStates()) {
      const refs = orderDomRefs[s.id];
      if (!refs) continue;
      if (document.activeElement !== refs.cb) refs.cb.checked = s.enabled;
      refs.status.textContent = (s.enabled ? '已启用' : '未启用') + (s.oneShot && s.completed ? ' · 本次已完成' : '');
      refs.count.textContent = s.id === 'strongReserve' ? '累计保留 ' + s.holdCount + ' 次' : '累计执行 ' + s.triggerCount + ' 次';
      const trigText = s.lastTrigger ? '第 ' + s.lastTrigger.runNumber + ' 局 ' + game.formatClock(s.lastTrigger.timeGame) : '—';
      refs.last.textContent = trigText + ' · ' + s.lastResult;
    }
  }

  function moduleEffectText(m) {
    const r3 = game.runWear[m] === 3;
    const map = {
      '主窑': '强怪提前 5 秒（主窑最差档）',
      '外墙': '敌速 +5%（外墙最差档）',
      '烟囱': '呼吸周期 -5 秒（烟囱最差档）',
      '门': '冷却恢复 +5 秒（门最差档）',
      '栈道': '无数值效果，失焦磨损并在状态条标异常',
      '粮仓': '金币收入 -5%（粮仓最差档）'
    };
    if (m === '栈道') return map[m];
    return map[m] + (r3 ? '［当前生效中］' : '［本局未生效］');
  }

  function renderWearTab() {
    const wearHtml = C.MODULES.map(m => {
      const w = game.wear[m], rw = game.runWear[m];
      return '<div class="item"><div class="row-between"><b>' + m + '</b><span>外观档：' + C.WEAR_TIERS[w] + ' ｜ 本局数值档：' + C.WEAR_TIERS[rw] + '</span><button data-repair="' + m + '">用 1 修复点降一档</button></div><div class="small">' + moduleEffectText(m) + '</div></div>';
    }).join('');
    if (setHtml($('wearList'), wearHtml)) document.querySelectorAll('[data-repair]').forEach(btn => {
      btn.onclick = () => { const r = game.useRepairPoint(btn.dataset.repair); if (!r.ok) toast(r.reason); renderAll(); };
    });
  }

  let selectedArtifactId = null;
  function renderGrowthTab() {
    const um = game.unmountedArtifacts;
    const umCounts = {};
    um.forEach(id => { umCounts[id] = (umCounts[id] || 0) + 1; });
    const umIds = Object.keys(umCounts).map(Number).sort((a, b) => a - b);
    if (um.length > 0 && !um.includes(selectedArtifactId)) selectedArtifactId = umIds[0];
    if (um.length === 0) selectedArtifactId = null;
    const umHtml = umIds.length
      ? umIds.map(id => { const d = game.artifactDefs.find(a => a.id === id); return '<button data-art="' + id + '" class="' + (selectedArtifactId === id ? 'active' : '') + '">' + d.name + '（改' + d.dimLabel + '）' + (umCounts[id] > 1 ? ' ×' + umCounts[id] : '') + '</button>'; }).join('')
      : '<span class="small">暂无待挂载构件（关闭自动挂载时新发放会进入这里；失焦攒派也会进入）</span>';
    if (setHtml($('unmountedRow'), umHtml)) document.querySelectorAll('[data-art]').forEach(b => { b.onclick = () => { selectedArtifactId = Number(b.dataset.art); renderGrowthTab(); }; });

    const tSel = $('selMountTower');
    const prevVal = tSel.value;
    setHtml(tSel, game.towers.map(t => {
      const pn = t.pairs ? t.pairs.length : 0;
      return '<option value="' + t.id + '">塔位 ' + (t.slotIndex + 1) + '：' + t.base + '·' + t.branch + '（槽位 ' + (t.artifacts.length + pn) + '/2' + (pn ? '，对子×' + pn : '') + '）</option>';
    }).join('') || '<option value="">请先建塔</option>');
    if (prevVal) tSel.value = prevVal;

    // 挂构件按钮行常驻：只在待挂有无变化时切换 innerHTML，按钮只绑定一次事件（避免每次刷新删了重建吃点击）
    let mountRow = $('selMountTower').parentNode.querySelector('.item-mount-row');
    const wantMountBtn = um.length > 0;
    if (wantMountBtn) {
      if (!mountRow) {
        mountRow = document.createElement('div');
        mountRow.className = 'row item-mount-row';
        $('selMountTower').parentNode.appendChild(mountRow);
      }
      setHtml(mountRow, '<button id="btnDoMount">挂构件（耗 1 储备并记八桶）</button>');
      const btn = $('btnDoMount');
      if (btn && !btn._boundMount) {
        btn._boundMount = true;
        btn.onclick = () => {
          const r = game.doOperation('挂构件', { artifactId: selectedArtifactId, towerId: Number($('selMountTower').value) }, true);
          if (!r.ok) toast(r.reason); else toast(r.note);
          renderAll();
        };
      }
    } else if (mountRow) {
      mountRow.remove();
    }

    setHtml($('fusionTable'), game.fusionPairs.map((p, i) => {
      const a = game.artifactDefs.find(x => x.id === p[0]), b = game.artifactDefs.find(x => x.id === p[1]);
      return '配对 ' + (i + 1) + '：' + a.name + ' + ' + b.name;
    }).join(' ｜ ') + '<br>合体效果：相当于再升 ' + game.p.fusionLevelBonus + ' 档（当前单级伤害倍率下约伤害 ×' + Math.pow(game.p.upgradeMul, game.p.fusionLevelBonus).toFixed(2) + '，已定基准可在参数页试调）。<br>对子规则：同名 2 张在同一座塔自动合成对子（占 1 槽，原单维效果 ×' + game.p.pairBonusMul + '）；对子作为 1 件仍可与其搭档单件触发上方合体。');

    game.ensureArtifactDeck(Math.max(36, game.artifactCursor + 12));
    const poolById = {}, usedCountById = {};
    const addPool = (id, tag) => { (poolById[id] = poolById[id] || []).push(tag); };
    um.forEach(id => addPool(id, '待挂'));
    game.towers.forEach(t => {
      t.artifacts.forEach(id => addPool(id, '塔' + (t.slotIndex + 1)));
      (t.pairs || []).forEach(id => { addPool(id, '对子@塔' + (t.slotIndex + 1)); addPool(id, '对子@塔' + (t.slotIndex + 1)); });
    });
    const totalPairs = game.towers.reduce((a, t) => a + (t.pairs ? t.pairs.length : 0), 0);
    const nextSix = [];
    for (let k = 0; k < 6; k++) nextSix.push(game.artifactDefs.find(a => a.id === game.artifactDeck[game.artifactCursor + k]).name);
    const deckToShow = game.artifactDeck.slice(0, Math.max(36, game.artifactCursor + 6));
    setHtml($('deckList'), '<div class="small" style="margin-bottom:6px">本轮 36 张循环供应｜已发 ' + game.artifactCursor + ' 张｜当前对子 ' + totalPairs + ' 个｜接下来 6 张：' + nextSix.join('、') + '</div>' +
      deckToShow.map((id, idx) => {
        const d = game.artifactDefs.find(a => a.id === id);
        let tag = '未发';
        if (idx < game.artifactCursor) {
          const u = usedCountById[id] || 0;
          usedCountById[id] = u + 1;
          tag = poolById[id] && poolById[id][u] ? poolById[id][u] : '已发';
        } else if (idx === game.artifactCursor) tag = '下一张';
        return '<div class="item" style="padding:4px 8px;margin:2px 0">' + (idx + 1) + '. ' + d.name + '（' + d.dimLabel + '）— ' + tag + '</div>';
      }).join('') + (um.length ? '<div class="small">待挂池：' + umIds.map(id => game.artifactDefs.find(a => a.id === id).name + (umCounts[id] > 1 ? '×' + umCounts[id] : '')).join('、') + '</div>' : ''));

    const cb = game.bucketIndex();
    setHtml($('bucketList'), game.buckets.map((recs, i) => {
      const isCur = i === cb;
      // 与运行时一致：「不做」记录只占名额不参与多数决，全是不做时回退规则表
      const hasVote = recs.some(r => r.action !== '不做');
      const mode = recs.length < 3 ? '未满3次→规则表' : (hasVote ? '学习层接管（多数决，「不做」不计票）' : '全为「不做」→规则表回退');
      const body = recs.length ? recs.map(r => escapeHtml(r.label)).join(' ｜ ') : '（空）';
      const hits = game.bucketHits && game.bucketHits[i] ? game.bucketHits[i] : 0;
      return '<div class="item" style="' + (isCur ? 'border-color:#F7CF99' : '') + '"><div class="row-between"><b>桶 ' + (i + 1) + '：' + game.bucketLabel(i) + (isCur ? ' ←当前局面' : '') + '</b><span class="small">' + recs.length + '/3 · ' + mode + ' · 亲手触发 ' + hits + ' 次</span></div><div class="small">' + body + '</div></div>';
    }).join(''));
  }

  // 参数面板
  const PARAM_FIELDS = [
    ['spawnRateScale', '刷怪密度倍率（呼吸强度）', 0.3, 3.5, 0.01, 'number'],
    ['enemyHpBase', '小怪基础血量（三档调校135）', 15, 170, 1, 'number'],
    ['strongHpMul', '强怪血量倍率（相对基础血量，三档调校9.1）', 2, 15, 0.1, 'number'],
    ['pathLengthScale', '路径长度旋钮（越大越慢）', 0.6, 1.6, 0.05, 'number'],
    ['cooldownSeconds', '操作冷却秒数（默认90）', 30, 180, 5, 'number'],
    ['cycleSeconds', '呼吸周期秒数（默认100）', 60, 160, 5, 'number'],
    ['baseIntegrityMax', '基地耐久上限（基准20）', 5, 60, 1, 'number'],
    ['integrityRegenPerSec', '耐久每秒自动缓回（三档调校0.013）', 0, 1, 0.001, 'number'],
    ['autoRetireDifficulty', '自动收工难度阈值（已定基准12，0=不自动收工）', 0, 30, 1, 'number'],
    ['wearPersistMode', '跨局磨损口径', 'visual', 'carry', null, 'select'],
    ['artifactEnabled', '启用叠层（构件与合体）', '', '', null, 'bool'],
    ['artifactEveryCycles', '构件发放间隔（每 N 呼吸周期，先试4）', 1, 10, 1, 'number'],
    ['pairBonusMul', '对子单维放大倍率（已定基准1.8）', 1.1, 3, 0.05, 'number'],
    ['fusionClusterRatio', '合体搭档成块比例（0=纯随机洗牌，已定基准；非0为实验对照）', 0, 1, 0.05, 'number'],
    ['autoBuyRepairPointWhenRich', '金币富余时自动买修复点（默认开启，可关闭回手动）', '', '', null, 'bool'],
    ['repairPointAutoSpend', '修复点常设指令（默认 priority 自动花，可关回手动）', 'off', 'priority', null, 'select'],
    ['repairKilnClearsRunWear', '修窑清到新（实验旋钮，三档定位候选用，未拍板）', '', '', null, 'bool'],
    ['richGoldThreshold', '自动买修复点的金币阈值', 100, 5000, 50, 'number'],
    ['repairPointEveryCleanCycles', '连续 N 个无受创周期 +1 修复点（已定基准4，0=关）', 0, 10, 1, 'number'],
    ['fusionLevelBonus', '合体再升档数（已定基准4.5）', 0.5, 8, 0.5, 'number'],
    ['powerCreepPerCycle', '每周期强度微爬（已退役实验对照，保持0）', 0, 0.12, 0.002, 'number'],
    ['breachGraceSeconds', '受创缓冲秒数（已定机制，基准120）', 0, 300, 5, 'number'],
    ['counterStrictness', '分支克制硬度（已定强克制1，0=对照）', 0, 1, 0.1, 'number'],
    ['upgradeMul', '单级伤害倍率（三档调校1.08）', 1.05, 1.3, 0.01, 'number'],
    ['upgradeCostExpBase', '升级费用指数底数（1=线性，三档调校1.42）', 1.0, 1.45, 0.01, 'number'],
    ['maxTowerLevel', '等级硬上限（三档调校20）', 4, 50, 1, 'number'],
    ['goldFullThreshold', '粮仓满仓金币线', 100, 5000, 50, 'number'],
    ['bucketLowHpRatio', '八桶血低划分比例', 0.1, 0.9, 0.05, 'number'],
    ['bucketGoldMode', '八桶金币划分口径', 'relative', 'fixed', null, 'select']
  ];

  function syncNightProfileSelect() {
    const sel = $('nightProfileSelect');
    if (!sel || !window.TDSimConst.NIGHT_PROFILES) return;
    const N = window.TDSimConst.NIGHT_PROFILES;
    const key = Object.prototype.hasOwnProperty.call(N, game.p.nightProfile) ? game.p.nightProfile : 'default';
    if (document.activeElement !== sel) sel.value = key;
    $('nightProfileNote').textContent = N[key].note + '（即改即存、不重开本局；只在失焦期间触发夜间抽取，每局最多 6 条、坏事件不损资源不推难度不变）';
  }

  function renderParamForm() {
    syncNightProfileSelect();
    const box = $('paramForm');
    box.innerHTML = PARAM_FIELDS.map(f => {
      const [key, label, min, max, step, kind] = f;
      let input;
      if (kind === 'bool') input = '<input type="checkbox" id="pm_' + key + '" ' + (game.p[key] ? 'checked' : '') + ' />';
      else if (kind === 'select') {
        if (key === 'bucketGoldMode') input = '<select id="pm_' + key + '"><option value="relative" ' + (game.p[key] !== 'fixed' ? 'selected' : '') + '>relative：买不起标准塔算金少（相对口径，防通胀失效）</option><option value="fixed" ' + (game.p[key] === 'fixed' ? 'selected' : '') + '>fixed：固定金币阈值判定（原口径）</option></select>';
        else if (key === 'repairPointAutoSpend') input = '<select id="pm_' + key + '"><option value="off" ' + (game.p[key] !== 'priority' ? 'selected' : '') + '>off：不自动花（手动）</option><option value="priority" ' + (game.p[key] === 'priority' ? 'selected' : '') + '>priority：自动托管下每 60 游戏秒按 外墙&gt;主窑&gt;门&gt;烟囱&gt;粮仓 自动花（默认）</option></select>';
        else input = '<select id="pm_' + key + '"><option value="visual" ' + (game.p[key] === 'visual' ? 'selected' : '') + '>visual：跨局只留外观，本局数值清零（贴合原文）</option><option value="carry" ' + (game.p[key] === 'carry' ? 'selected' : '') + '>carry：外观与数值一起带入下一局（对照）</option></select>';
      }
      else input = '<input type="range" id="pm_' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + game.p[key] + '" /> <span id="pv_' + key + '">' + game.p[key] + '</span>';
      return '<div class="k">' + label + '</div><div>' + input + '</div>';
    }).join('');
    PARAM_FIELDS.forEach(f => {
      if (f[5] === 'number') {
        const inp = $('pm_' + f[0]);
        inp.oninput = () => { $('pv_' + f[0]).textContent = inp.value; };
      }
    });
  }

  function collectParams() {
    const p = {};
    for (const f of PARAM_FIELDS) {
      const [key, , , , , kind] = f;
      const el = $('pm_' + key);
      if (kind === 'bool') p[key] = el.checked;
      else if (kind === 'select') p[key] = el.value;
      else p[key] = Number(el.value);
    }
    return p;
  }

  function applyParamsAndRestart(newP) {
    Object.assign(game.p, newP);
    safeSave(LS_PARAMS, game.p);
    game.startNewRun(false);
    renderAll();
    syncPresetHighlight();
  }

  const PRESETS = {
    low: Object.assign({}, LEGACY_DEFAULTS, { spawnRateScale: 1.0, enemyHpBase: 34 }),
    mid: Object.assign({}, LEGACY_DEFAULTS, { spawnRateScale: 1.42, enemyHpBase: 39 }),
    high: Object.assign({}, LEGACY_DEFAULTS, { spawnRateScale: 1.5, enemyHpBase: 42, autoRetireDifficulty: 12 })
  };

  function presetMatches(P) {
    for (const k of Object.keys(P)) {
      const cur = game.p[k], want = P[k];
      if (typeof cur === 'number' && typeof want === 'number') {
        if (Math.abs(cur - want) >= 1e-9) return false;
      } else if (cur !== want) return false;
    }
    return true;
  }

  // 预设按钮高亮跟随当前参数：与某个预设完全一致才高亮，不匹配任何预设时全部清除
  function syncPresetHighlight() {
    document.querySelectorAll('.preset-btn').forEach(b => {
      b.classList.remove('active', 'primary');
      const cp = b.dataset.cpreset;
      const P = cp && CURATED_PRESETS[cp] ? CURATED_PRESETS[cp].params
        : (b.dataset.preset && PRESETS[b.dataset.preset] ? PRESETS[b.dataset.preset] : null);
      if (!P || !presetMatches(P)) return;
      b.classList.add('active');
      if (cp) b.classList.add('primary');
    });
  }

  // 实测报告
  function runOneSim(label, paramPatch, strat, humanEveryMin, buildStarter) {
    const g = new window.TDSim.Game({ seed: 2026, params: Object.assign({}, game.p, paramPatch) });
    for (const m of C.MODULES) g.wear[m] = 0;
    g.strategy = strat; g.autoPilot = true;
    if (buildStarter) { g.buildTower(0, '直射', '破甲'); g.buildTower(2, '溅射', '群伤'); g.buildTower(5, '连射', '速射'); }

    // 累计多局数据（开局/收工清空 runStats 前先把上一局累加进来）
    const accOps = { '修窑': 0, '升塔': 0, '换策略': 0, '不做': 0, '挂构件': 0 };
    let accManual = 0, accBreaches = 0, maxDifficulty = g.difficulty;
    const runDurations = [];
    const origStart = g.startNewRun.bind(g);
    function flushRunStats() {
      for (const k of Object.keys(accOps)) accOps[k] += g.runStats.operations[k] || 0;
      accManual += g.runStats.manualOps;
      accBreaches += g.runStats.breaches;
    }
    g.startNewRun = function () { flushRunStats(); runDurations.push(g.runElapsedGame / 60); origStart(false); };

    const totalGameTarget = 8 * 3600;
    let simMin = 0, nextHumanAt = humanEveryMin > 0 ? humanEveryMin : Infinity, totalGameSec = 0, iterGuard = 0;
    while (totalGameSec < totalGameTarget && iterGuard < 50000) {
      iterGuard++;
      const stepGame = 10;
      totalGameSec += stepGame;
      // 玩家回来前 6 游戏分钟关闭自动托管让操作储备自然回满
      if (humanEveryMin > 0) g.autoPilot = ((simMin % humanEveryMin) < (humanEveryMin - 6));
      g.step(stepGame, { unfocused: false });
      simMin += stepGame / 60;
      maxDifficulty = Math.max(maxDifficulty, g.difficulty);
      if (simMin >= nextHumanAt) {
        // 模拟玩家回来手动操作一次：暂时冻结自动托管吃储备，由玩家亲手选动作
        const wasAuto = g.autoPilot;
        g.autoPilot = false;
        const dec = g.ruleDecision(g.strategy);
        if (g.reserve >= 1) {
          if (dec.action === '换策略') g.doOperation('换策略', { strategy: g.strategy }, true);
          else if (dec.action === '升塔') g.doOperation('升塔', { buildFirst: true }, true);
          else g.doOperation(dec.action, {}, true);
        }
        g.autoPilot = wasAuto;
        nextHumanAt += humanEveryMin;
      }
    }
    flushRunStats();
    const bucketsUsed = g.buckets.filter(b => b.length > 0).length;
    const bucketsFull3 = g.buckets.filter(b => b.length >= 3).length;
    const bucketsTakeover = g.buckets.filter(b => b.length >= 3 && b.some(r => r.action !== '不做')).length;
    const avgRunMin = runDurations.length ? (runDurations.reduce((a, b) => a + b, 0) / runDurations.length).toFixed(1) : '整局未收工';
    return {
      label, hours: (totalGameSec / 3600).toFixed(2), runs: g.runNumber - 1, avgRunMin,
      breaches: accBreaches, maxDifficulty, endDifficulty: g.difficulty,
      avgBreachGapMin: accBreaches > 0 ? ((totalGameSec / 60) / accBreaches).toFixed(2) : '∞',
      towers: g.towers.length, gold: Math.round(g.gold), ops: accOps,
      manualOps: accManual, bucketsUsed, bucketsFull3, bucketsTakeover,
      repairs: g.getTotalRepairPoints(),
      wear: C.MODULES.map(m => m + g.wear[m]).join(' '),
      fusions: g.towers.filter(t => t.fused).length,
      artifactsIssued: g.artifactCursor
    };
  }

  function generateReport(lines) {
    $('reportBox').value = lines.join('\n');
    $('reportBox').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function makeReportContent(title) {
    const lines = [title, '生成时间：' + new Date().toLocaleString(), '参数来源：当前网页实验参数（非正式定稿数值）', ''];
    lines.push('一、当前实时实例快照');
    const s = game.getSummary();
    lines.push('局号=' + s.runNumber + '，本局游戏时间=' + s.runMinutes.toFixed(1) + ' 分钟，难度=' + s.difficulty + '，本局受创=' + s.runStats.breaches + '，塔位=' + s.towerCount + '/' + s.maxSlots);
    lines.push('当前操作计数：修窑=' + s.runStats.operations['修窑'] + '，升塔/补塔=' + s.runStats.operations['升塔'] + '，换策略=' + s.runStats.operations['换策略'] + '，不做=' + s.runStats.operations['不做'] + '，挂构件=' + s.runStats.operations['挂构件']);
    lines.push('外观磨损档：' + C.MODULES.map(m => m + game.wear[m]).join('，'));
    lines.push('八桶记录条数：' + game.buckets.map(b => b.length).join(',') + '（满 3 条桶数=' + game.buckets.filter(b => b.length >= 3).length + '）');
    lines.push('');
    lines.push('二、8 小时连续游戏时间对照实测（开局布 3 塔 + 自动托管，参数同当前）');
    const cases = [
      ['保守先修窑 · 纯自动(0次手动)', '保守', 0, {}],
      ['均衡按缺口补 · 纯自动(0次手动)', '均衡', 0, {}],
      ['贪先升塔 · 纯自动(0次手动)', '贪', 0, {}],
      ['均衡 · 每 30 游戏分钟回来手动 1 次', '均衡', 30, {}],
      ['均衡 · 高压 x1.5 且开收工阈值12', '均衡', 0, { spawnRateScale: 1.5, enemyHpBase: 42, autoRetireDifficulty: 12 }],
      ['均衡 · 高压 x1.5 + 富余金币自动买修复点', '均衡', 0, { spawnRateScale: 1.5, enemyHpBase: 42, autoBuyRepairPointWhenRich: true }]
    ];
    for (const c of cases) {
      const r = runOneSim(c[0], c[3], c[1], c[2], true);
      lines.push('- ' + r.label + '：累计受创=' + r.breaches + ' 次（平均间隔 ' + r.avgBreachGapMin + ' 游戏分钟），峰值难度=' + r.maxDifficulty + '，收工开新局=' + r.runs + ' 次（平均单局 ' + r.avgRunMin + ' 游戏分钟），当前塔=' + r.towers);
      lines.push('  跨局累计操作：修=' + r.ops['修窑'] + ' 升/补=' + r.ops['升塔'] + ' 换策略=' + r.ops['换策略'] + ' 不做=' + r.ops['不做'] + ' 挂构件=' + r.ops['挂构件'] + '；手动样本写入=' + r.manualOps + ' 条');
      lines.push('  八桶填充：有记录桶数=' + r.bucketsUsed + '/8，满 3 条桶数=' + r.bucketsFull3 + '/8（其中含实际操作可接管=' + r.bucketsTakeover + '/8）；修复点=' + r.repairs + '；外观磨损：' + r.wear);
    }
    lines.push('');
    lines.push('三、性能压测（当前网页内实测）');
    const gPerf = new window.TDSim.Game({ seed: 4242, params: Object.assign({}, game.p, { spawnRateScale: 0 }) });
    let fixedSteps = 0;
    const origFS = gPerf._stepFixed.bind(gPerf);
    gPerf._stepFixed = function (dt) { fixedSteps++; origFS(dt); };
    const pt0 = performance.now();
    gPerf.advanceGame(200);
    const perfMs = performance.now() - pt0;
    lines.push('- 10Hz 固定步长推进 200 游戏秒：实际执行 ' + fixedSteps + ' 逻辑步，耗时 ' + perfMs.toFixed(2) + 'ms（200 倍速每秒需 2000 步，预算 1000ms）。');
    return lines;
  }

  // ---------- 事件绑定 ----------
  document.querySelectorAll('.speed-btn').forEach(b => {
    b.onclick = () => { speed = Number(b.dataset.speed); document.querySelectorAll('.speed-btn').forEach(x => x.classList.toggle('active', x === b)); };
  });
  $('gameCanvas').addEventListener('click', (ev) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const x = (ev.clientX - rect.left) * (640 / rect.width), y = (ev.clientY - rect.top) * (420 / rect.height);
    const slots = game.slotPositions(640, 420);
    let best = 0, bd = 1e9;
    for (const s of slots) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s.index; } }
    if (bd < 40) { selectedSlot = best; renderAll(); }
  });
  $('btnBuild').onclick = () => {
    const r = game.buildTower(selectedSlot, $('selBase').value, $('selBranch').value);
    toast(r.ok ? '建塔成功：' + $('selBase').value + '·' + $('selBranch').value : r.reason);
    renderAll();
  };
  $('btnUpgradeSel').onclick = () => {
    const t = game.towers.find(x => x.slotIndex === selectedSlot);
    if (!t) { toast('请先选中一座已有塔'); return; }
    const r = game.doOperation('升塔', { towerId: t.id }, true);
    toast(r.ok ? r.note : r.reason); renderAll();
  };
  $('btnSellSel').onclick = () => {
    const t = game.towers.find(x => x.slotIndex === selectedSlot);
    if (!t) { toast('该塔位没有塔'); return; }
    const r = game.sellTower(t.id);
    toast(r.ok ? '拆塔退款 ' + r.refund + ' 金币' : r.reason); renderAll();
  };
  $('btnStarter').onclick = () => {
    const plans = [[0, '直射', '破甲'], [2, '溅射', '群伤'], [5, '连射', '速射']];
    for (const p of plans) game.buildTower(p[0], p[1], p[2]);
    renderAll();
  };
  $('btnClearLog').onclick = () => { $('logList').innerHTML = ''; logRenderedTopId = game.log.length ? game.log[game.log.length - 1].id : 0; };

  $('actRepair').onclick = () => { const r = game.doOperation('修窑', {}, true); toast(r.ok ? r.note : r.reason); renderAll(); };
  $('actUpgrade').onclick = () => { const r = game.doOperation('升塔', {}, true); toast(r.ok ? r.note : r.reason); renderAll(); };
  $('actIdle').onclick = () => { const r = game.doOperation('不做', {}, true); toast(r.ok ? '已记一次「不做」入当前桶' : r.reason); renderAll(); };
  document.querySelectorAll('.strat-btn').forEach(b => {
    b.onclick = () => { const r = game.doOperation('换策略', { strategy: b.dataset.strat }, true); toast(r.ok ? r.note : r.reason); renderAll(); };
  });
  $('chkAuto').onchange = () => { game.autoPilot = $('chkAuto').checked; renderAll(); };
  $('chkAutoMount').onchange = () => { game.artifactAutoMount = $('chkAutoMount').checked; };

  $('btnFocusSim30').onclick = () => {
    game.fastSimulate(30 * 60, { unfocused: true, stepReal: 1 });
    game.resumeFromUnfocus();
    doCatchupFast();
    toast('已快进失焦 30 真实分钟并回焦追平'); renderAll();
  };
  $('btnSuspend2h').onclick = () => {
    game.suspend(7200);
    game.resumeFromUnfocus();
    doCatchupFast();
    toast('已模拟挂起 2 小时并追平（见战报跳过记录）'); renderAll();
  };
  $('btnNight6').onclick = () => {
    let guard = 0;
    while (game.nightEventsThisNight < game.p.nightMaxPerNight && guard < 10) { game._advanceRealDrivers(game.p.nightEventRealMinutes * 60, true); guard++; }
    toast('本夜夜间事件已抽至 ' + game.nightEventsThisNight + '/6 条'); renderAll();
  };
  $('btnRun8h').onclick = () => {
    toast('正在跑 8 小时四组对照实测…');
    setTimeout(() => { generateReport(makeReportContent('【8 小时挂机对照实测报告】')); toast('实测完成，报告已生成'); }, 30);
  };
  $('btnGenReport').onclick = () => generateReport(makeReportContent('【当前实测报告】'));
  $('btnCopyReport').onclick = () => {
    const txt = $('reportBox').value;
    if (!txt) { toast('请先生成报告'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => toast('报告已复制'));
    else { $('reportBox').select(); document.execCommand('copy'); toast('报告已复制'); }
  };
  $('btnRetireNow').onclick = () => { game.retire('手动收工'); toast('已收工（修复点按上限结算）并开启第 ' + game.runNumber + ' 局'); renderAll(); };
  $('btnNewRunClean').onclick = () => {
    if (!window.confirm('确定清空持久化的学习桶、外观磨损、修复点与简报暂不状态？参数与自动指令设置将保留。')) return;
    try { localStorage.removeItem(LS_STORE); localStorage.removeItem(LS_BRIEF_SNOOZE); } catch (e) {}
    const p = Object.assign({}, game.p);
    game = new window.TDSim.Game({ seed: game.seed, params: p, persistStore });
    game.brief = new window.TDSimBrief.Briefing(game);
    lastBriefSnoozeJson = '{}';
    mountOrders(game, ordersConfig);
    renderAll();
  };

  // 照办：把对应开关设为开启，并同步参数页与持久化；暂不：持久化到 LS_BRIEF_SNOOZE，条件消失或开启后自动解除并可再提示
  $('briefLatest').onclick = (ev) => {
    const snoozeBtn = ev.target.closest('[data-briefsnooze]');
    if (snoozeBtn) {
      const ok = game.brief.snooze(snoozeBtn.dataset.briefsnooze);
      if (ok) saveBriefSnoozedIfChanged();
      toast(ok ? '已设为暂不：条件消失或重新开启后会再提示' : '这条建议现在不适用');
      renderBrief();
      return;
    }
    const btn = ev.target.closest('[data-briefapply]');
    if (!btn) return;
    const ok = game.brief.apply(btn.dataset.briefapply);
    if (ok) safeSave(LS_PARAMS, Object.assign({}, game.p));
    renderParamForm();
    toast(ok ? '已照办：实验开关已打开（参数页可关）' : '这条建议现在不适用');
    renderBrief();
  };

  document.querySelectorAll('.tab-btn').forEach(b => {
    b.onclick = () => {
      document.querySelectorAll('.tab-btn').forEach(x => x.classList.toggle('active', x === b));
      document.querySelectorAll('.tabpane').forEach(p => p.classList.toggle('active', p.id === 'tab-' + b.dataset.tab));
      renderAll();
    };
  });
  document.querySelectorAll('.preset-btn').forEach(b => {
    b.onclick = () => {
      if (b.dataset.cpreset) {
        applyParamsAndRestart(Object.assign({}, CURATED_PRESETS[b.dataset.cpreset].params, { bucketGoldMode: game.p.bucketGoldMode }));
        toast('已应用预设：' + CURATED_PRESETS[b.dataset.cpreset].label);
      } else {
        applyParamsAndRestart(Object.assign({}, PRESETS[b.dataset.preset]));
        toast('已应用旧版对照预设');
      }
      renderParamForm();
      syncPresetHighlight();
    };
  });

  // 数值实验室：后台分片批量寻参
  let labRunning = false;
  function evalCandidate(p, goal) {
    const metrics = [];
    for (const seed of [101, 202]) {
      const g = new window.TDSim.Game({ seed, params: p });
      g.strategy = '均衡'; g.autoPilot = true;
      g.buildTower(0, '直射', '破甲'); g.buildTower(2, '溅射', '群伤'); g.buildTower(5, '连射', '速射');
      let cumB = 0, peakD = 0, totG = 0;
      const origStart = g.startNewRun.bind(g);
      g.startNewRun = function () { cumB += g.runStats.breaches; origStart(false); };
      const hourB = [];
      for (let h = 0; h < 4; h++) {
        const before = cumB + g.runStats.breaches;
        while (totG < (h + 1) * 3600) { g.step(20, { unfocused: false }); totG += 20; }
        hourB.push((cumB + g.runStats.breaches) - before);
        peakD = Math.max(peakD, g.difficulty);
      }
      const runs = g.runNumber - 1;
      metrics.push({ totB: cumB + g.runStats.breaches, runs, hourB, peakD });
    }
    const avg = k => metrics.reduce((a, m) => a + m[k], 0) / metrics.length;
    const totB = avg('totB'), runs = avg('runs'), peakD = avg('peakD');
    const hAvg = [0, 1, 2, 3].map(i => metrics.reduce((a, m) => a + m.hourB[i], 0) / metrics.length);
    const avgRunMin = runs > 0.05 ? (4 * 60 / (runs + 1)) : 240;
    let score = 0;
    if (goal === 'activeHour') {
      score = hAvg.reduce((acc, v) => acc + Math.abs(Math.min(v, 30) - 8), 0);
      if (hAvg[0] < 0.5) score += 18;
      if (peakD > 60) score += (peakD - 60) * 0.8;
      score += runs * 3;
    } else if (goal === 'retireRhythm') {
      score = Math.abs(avgRunMin - 65) * 0.5 + runs * 0 + totB * 0.05;
      if (runs < 2) score += 30;
      if (peakD > 20) score += (peakD - 20) * 2;
    } else {
      score = totB * 1.5 + runs * 20;
    }
    return { score: +score.toFixed(1), totB: +totB.toFixed(1), runs: +runs.toFixed(1), avgRunMin: +avgRunMin.toFixed(1), peakD: +peakD.toFixed(1), hAvg: hAvg.map(x => +x.toFixed(1)) };
  }

  function startLab() {
    if (labRunning) return;
    labRunning = true;
    const goal = $('labGoal').value;
    const totalN = Number($('labCount').value);
    const rng = C.mulberry32(Date.now() & 0xffffff);
    const basePreset = goal === 'activeHour' ? CURATED_PRESETS.retireFast.params : goal === 'retireRhythm' ? CURATED_PRESETS.retireSlow.params : CURATED_PRESETS.cozy.params;
    const list = [];
    $('btnLabRun').disabled = true;
    let done = 0;
    function stepOne() {
      if (done >= totalN) {
        labRunning = false;
        $('btnLabRun').disabled = false;
        list.sort((a, b) => a.score - b.score);
        $('labStatus').textContent = '寻参完成：已评估 ' + totalN + ' 组 × 2 种子。以下按匹配度排序，点按钮直接应用试玩。';
        $('labBar').style.width = '100%';
        $('labResults').innerHTML = list.slice(0, 8).map((item, i) => {
          const p = item.p, m = item.m;
          const idx = i;
          return '<div class="item"><div class="row-between"><b>第 ' + (i + 1) + ' 名（评分 ' + item.score + '）</b><button data-labapply="' + item.id + '" class="primary">应用这组参数试玩</button></div><div class="small">密度x' + p.spawnRateScale.toFixed(2) + '｜基础敌血 ' + p.enemyHpBase + '｜耐久缓回 ' + p.integrityRegenPerSec + '/s｜受创缓冲 ' + p.breachGraceSeconds + 's｜收工阈值 ' + p.autoRetireDifficulty + '（微爬恒0）</div><div class="small">实测（2种子均值）：4h 累计受创 ' + m.totB + '，收工 ' + m.runs + ' 次（平均单局约 ' + m.avgRunMin + ' 分钟），峰值难度 ' + m.peakD + '，4 个小时段受创=[' + m.hAvg.join(', ') + ']</div></div>';
        }).join('');
        $('labResults').dataset.results = JSON.stringify(list.slice(0, 8));
        document.querySelectorAll('[data-labapply]').forEach(btn => {
          btn.onclick = () => {
            const arr = JSON.parse($('labResults').dataset.results);
            const it = arr.find(x => x.id === Number(btn.dataset.labapply));
            if (!it) return;
            applyParamsAndRestart(Object.assign({}, it.p, { bucketGoldMode: game.p.bucketGoldMode }));
            renderParamForm();
            toast('已应用实验室参数并开启新局，去点「实时运行」试玩吧');
          };
        });
        return;
      }
      const p = Object.assign({}, game.p, basePreset);
      if (goal === 'activeHour') {
        p.spawnRateScale = +(0.42 + rng() * 0.33).toFixed(2);
        p.enemyHpBase = Math.round(105 + rng() * 35);
        p.integrityRegenPerSec = +(rng() * 0.02).toFixed(3);
        p.breachGraceSeconds = [110, 120, 135][Math.floor(rng() * 3)];
      } else if (goal === 'retireRhythm') {
        p.spawnRateScale = +(0.42 + rng() * 0.2).toFixed(2);
        p.enemyHpBase = Math.round(105 + rng() * 30);
        p.integrityRegenPerSec = +(rng() * 0.02).toFixed(3);
        p.breachGraceSeconds = [120, 135, 150][Math.floor(rng() * 3)];
      } else {
        p.spawnRateScale = +(0.35 + rng() * 0.25).toFixed(2);
        p.enemyHpBase = Math.round(80 + rng() * 40);
        p.integrityRegenPerSec = +(0.01 + rng() * 0.04).toFixed(3);
        p.breachGraceSeconds = [120, 150, 180][Math.floor(rng() * 3)];
      }
      p.powerCreepPerCycle = 0;
      p.baseIntegrityMax = [20, 30, 40][Math.floor(rng() * 3)];
      p.smallLeakDamage = goal === 'lowBreach' ? 1 : 2;
      p.autoRetireDifficulty = 12;
      p.repairPointEveryCleanCycles = [3, 4, 5, 6][Math.floor(rng() * 4)];
      p.counterStrictness = 1;
      const m = evalCandidate(p, goal);
      list.push({ id: done, p, m, score: m.score });
      done++;
      $('labBar').style.width = Math.round(done / totalN * 100) + '%';
      $('labStatus').textContent = '寻参进行中：' + done + ' / ' + totalN + ' 组…';
      setTimeout(stepOne, 10);
    }
    setTimeout(stepOne, 20);
  }
  $('btnLabRun').onclick = startLab;
  $('btnApplyParams').onclick = () => { applyParamsAndRestart(collectParams()); toast('参数已保存并应用到新局'); };
  $('nightProfileSelect').onchange = () => {
    const v = $('nightProfileSelect').value;
    if (!window.TDSimConst.NIGHT_PROFILES[v]) return;
    game.p.nightProfile = v;
    safeSave(LS_PARAMS, game.p);
    syncNightProfileSelect();
    toast('过夜安排已切换为「' + window.TDSimConst.NIGHT_PROFILES[v].label + '」（下一失焦夜间时段生效）');
  };
  $('btnBuyRp').onclick = () => { const r = game.buyRepairPoint(); toast(r.ok ? '已购买 1 修复点' : r.reason); renderAll(); };
  $('btnClearLearn').onclick = () => {
    for (let i = 0; i < 8; i++) game.buckets[i] = [];
    game.bucketHits = new Array(8).fill(0);
    game.savePersist(); toast('八桶学习记录已清空'); renderAll();
  };

  buildOrdersPanel();
  renderParamForm();
  syncPresetHighlight();
  renderAll();
  window.__tdDebug = { get game() { return game; }, renderAll, handleFrameTime };
})();
