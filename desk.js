/* 多防线战术沙盘原型页面驱动（实验层）：只调用 Desk / Game / Brief / Orders / TDRender 公开接口，不加载 app.js */
(function () {
  'use strict';

  const LS_PARAMS = 'td-desk-params';
  const LS_STORE_PREFIX = 'td-desk-store-';
  const SHARED_POOL_INIT = 5;
  const WEAR_TIERS = ['新', '旧', '裂', '塌'];
  const MODULES = window.TDSim.consts.MODULES;
  const STRATEGIES = window.TDSim.consts.STRATEGIES;
  const ORDER_CARDS = (window.TDSimOrders && window.TDSimOrders.CARDS) || [];
  const VISIBLE_ORDER_CARDS = ORDER_CARDS.filter(m => !m.hidden);
  const Desk = window.TDSimDesk.Desk;
  const DEFAULTS = window.TDSimDesk.DEFAULT_DESK_CONFIG;

  const el = id => document.getElementById(id);
  const overviewEl = el('overview');
  const lineActionsEl = el('lineActions');
  const lineOrdersEl = el('lineOrders');
  const feedListEl = el('feedList');
  const feedLineSel = el('feedFilterLine');
  const feedTypeSel = el('feedFilterType');
  const broadcastBarEl = el('broadcastBar');
  const deskCanvas = el('deskCanvas');
  const deskStatusCanvas = el('deskStatusCanvas');
  const lineCountSel = el('deskLineCount');
  const scaleSel = el('deskScale');
  const nightProfileSel = el('deskNightProfile');
  const sharedPoolCb = el('deskSharedPool');
  const deskMsgEl = el('deskMsg');

  let desk = null;
  let timerId = null;
  let lastTickAt = 0;
  let lastSaveAt = 0;
  let wasHidden = false;
  let lastOverviewHtml = '';
  let lastFeedHtml = '';
  let ordersRenderedLineId = null;
  let feedFilterLineCount = 0;
  let overviewPointer = false, feedPointer = false;

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function lsGet(k) {
    try { return window.localStorage.getItem(k); } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { window.localStorage.setItem(k, v); } catch (e) {}
  }

  function persistStoreFactory(lineId) {
    const key = LS_STORE_PREFIX + String(lineId);
    return {
      load() {
        try {
          const raw = lsGet(key);
          if (!raw) return null;
          const parsed = JSON.parse(raw);
          return parsed && typeof parsed === 'object' ? parsed : null;
        } catch (e) { return null; }
      },
      save(data) {
        lsSet(key, JSON.stringify(data));
      }
    };
  }

  function loadSavedConfig() {
    const def = {
      lineCount: DEFAULTS.lineCount,
      baseSeed: DEFAULTS.baseSeed,
      unattendedTimeScale: DEFAULTS.unattendedTimeScale,
      globalFallback: true,
      sharedRepairPool: false,
      sharedRepair: undefined,
      focusedLineId: '1',
      preSharedRepairByLine: null,
      paramsByLine: undefined,
      strategiesByLine: undefined,
      ordersConfigByLine: undefined,
    };
    let raw = null;
    try {
      const txt = lsGet(LS_PARAMS);
      if (txt) raw = JSON.parse(txt);
    } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return def;

    const lc = Number(raw.lineCount);
    if (Number.isInteger(lc) && lc >= 2 && lc <= 4) def.lineCount = lc;
    if (typeof raw.baseSeed === 'number' && isFinite(raw.baseSeed)) def.baseSeed = raw.baseSeed;
    const version = Number(raw.deskConfigVersion);
    if (!Number.isFinite(version) || version < 2) {
      def.unattendedTimeScale = 0.5;
      def.globalFallback = true;
    } else {
      if (raw.unattendedTimeScale === 0.25 || raw.unattendedTimeScale === 0.5) def.unattendedTimeScale = raw.unattendedTimeScale;
      def.globalFallback = raw.globalFallback !== undefined ? !!raw.globalFallback : true;
    }
    def.sharedRepairPool = raw.sharedRepairPool === true;
    if (typeof raw.sharedRepair === 'number' && isFinite(raw.sharedRepair) && raw.sharedRepair >= 0) def.sharedRepair = raw.sharedRepair;
    if (Array.isArray(raw.preSharedRepairByLine)) def.preSharedRepairByLine = raw.preSharedRepairByLine.slice();
    if (typeof raw.focusedLineId === 'string' && Number(raw.focusedLineId) >= 1 && Number(raw.focusedLineId) <= def.lineCount) {
      def.focusedLineId = String(Number(raw.focusedLineId));
    }
    if (Array.isArray(raw.paramsByLine)) def.paramsByLine = raw.paramsByLine;
    if (Array.isArray(raw.strategiesByLine)) def.strategiesByLine = raw.strategiesByLine;
    if (Array.isArray(raw.ordersConfigByLine)) def.ordersConfigByLine = raw.ordersConfigByLine;
    return def;
  }

  function onLineParamsChange() {
    saveDeskConfig();
  }

  function createDeskFromSaved(saved) {
    const sharedInit = saved.sharedRepairPool
      ? (typeof saved.sharedRepair === 'number' && isFinite(saved.sharedRepair) ? saved.sharedRepair : SHARED_POOL_INIT)
      : undefined;
    return new Desk({
      lineCount: saved.lineCount,
      baseSeed: saved.baseSeed,
      unattendedTimeScale: saved.unattendedTimeScale,
      globalFallback: saved.globalFallback !== undefined ? saved.globalFallback : true,
      sharedRepairPool: saved.sharedRepairPool,
      sharedRepairPoints: sharedInit,
      preSharedRepairByLine: saved.preSharedRepairByLine,
      paramsByLine: saved.paramsByLine,
      strategiesByLine: saved.strategiesByLine,
      ordersConfigByLine: saved.ordersConfigByLine,
      focusedLineId: saved.focusedLineId,
      autoPilot: true,
      persistStoreFactory,
      onLineParamsChange,
    });
  }

  function saveDeskConfig() {
    if (!desk) return;
    lsSet(LS_PARAMS, JSON.stringify(Object.assign(desk.getConfigSnapshot(), { deskConfigVersion: 2 })));
  }

  function saveAllPersist() {
    if (!desk) return;
    for (const line of desk.lines) {
      try { line.game.savePersist(); } catch (e) {}
    }
  }

  function setMsg(text) {
    deskMsgEl.textContent = text;
  }

  function formatScale(s) {
    return String(Math.round(Number(s) * 100) / 100);
  }

  function focusedLine() {
    return desk.lines.find(l => l.id === desk.focusedLineId) || desk.lines[0];
  }

  function renderCard(line, sl) {
    const id = line.id;
    const isFoc = line.focused;
    const g = line.game;
    const speedText = isFoc ? '1×' : (formatScale(desk.unattendedTimeScale) + '×');
    let rsvBoxes = '';
    for (let i = 0; i < g.p.maxReserve; i++) {
      rsvBoxes += '<span class="rsvBox' + (i < sl.reserve ? ' on' : '') + '"></span>';
    }
    const opts = STRATEGIES.map(s => '<option value="' + esc(s) + '"' + (s === sl.strategy ? ' selected' : '') + '>' + esc(s) + '</option>').join('');

    let wearHtml = '<div class="small muted">六模块（外观档，/局内塌 为本局塌档惩罚）</div><div class="wearGrid">';
    for (const m of MODULES) {
      const w = sl.wear[m] || 0;
      const rw = sl.runWear[m] || 0;
      const cls = 'wearChip' + (w >= 3 ? ' w3' : w === 2 ? ' w2' : '') + (rw >= 3 ? ' runCollapse' : '');
      const label = m + ' ' + (WEAR_TIERS[w] || '新') + (rw >= 3 ? '/局内塌' : '');
      wearHtml += '<span class="' + cls + '" title="' + esc(m) + '：外观 ' + esc(WEAR_TIERS[w]) + '，局内 ' + esc(WEAR_TIERS[rw]) + '">' + esc(label) + '</span>';
    }
    wearHtml += '</div>';

    const b = sl.latestBrief;
    let briefHtml = '<div class="briefMini">';
    if (b) {
      const trig = b.trigger + (b.alsoTrigger ? '+' + b.alsoTrigger : '');
      let txt = (b.points && b.points.length && b.points[0] && b.points[0].text)
        ? b.points[0].text
        : String(b.summary || '');
      if (txt.length > 96) txt = txt.slice(0, 96) + '…';
      briefHtml += '<div><span class="briefTrig">' + esc(trig) + '</span><span class="feedClock">' + esc(b.clock) + '</span></div><div class="briefText">' + esc(txt) + '</div>';
    } else {
      briefHtml += '<span class="muted">简报：暂无（事件触发或兜底时更新）</span>';
    }
    const suggs = line.brief.suggestions();
    if (suggs.length) {
      briefHtml += '<div class="suggRow">' + suggs.map(s =>
        '<button type="button" data-deskapply="' + esc(s.id) + '" data-line="' + esc(id) + '">照办：' + esc(s.text) + '</button>' +
        '<button type="button" data-desksnooze="' + esc(s.id) + '" data-line="' + esc(id) + '">暂不</button>'
      ).join('') + '</div>';
    }
    briefHtml += '</div>';

    return '<div class="ovCard card' + (isFoc ? ' isFocused' : '') + '" data-linecard="' + esc(id) + '">' +
      '<div class="ovTop"><span class="ovTitle">第 ' + (line.index + 1) + ' 路</span>' +
        '<span class="ovTopBtns"><button type="button" data-focusline="' + esc(id) + '" class="' + (isFoc ? 'focusedBtn' : '') + '">' + (isFoc ? '关注中' : '关注') + '</button>' +
        '<span class="speedTag' + (isFoc ? ' fast' : '') + '">' + speedText + '</span></span></div>' +
      '<div class="statGrid">' +
        '<span class="statItem">难度 <b>' + sl.difficulty + '/' + g.p.autoRetireDifficulty + '</b></span>' +
        '<span class="statItem">本局受创 <b>' + sl.breachesThisRun + '</b></span>' +
        '<span class="statItem">耐久 <b>' + Math.ceil(sl.integrity) + '/' + sl.integrityMax + '</b></span>' +
        '<span class="statItem">金币 <b>' + Math.round(sl.gold) + '</b></span>' +
        '<span class="statItem">储备 <b>' + sl.reserve + '</b><span class="rsvBoxes">' + rsvBoxes + '</span></span>' +
        '<span class="statItem">修复点 <b>' + sl.totalRepairPoints + '</b>' + (desk.sharedRepairPool ? '<small class="muted">(共享)</small>' : '') + '</span>' +
        '<span class="statItem">塔数 <b>' + sl.towerCount + '</b></span>' +
        '<span class="statItem">局号 <b>第 ' + sl.runNumber + ' 局</b></span>' +
        '<span class="statItem muted">跳广 ' + sl.skippedBroadcasts + '</span>' +
      '</div>' +
      '<div class="strategyRow"><label>姿态 <select data-linestrategy="' + esc(id) + '">' + opts + '</select></label>' +
      '<span class="small muted">切换扣 1 储备</span><span class="small muted">托管：' + (sl.autoPilot ? '开' : '关') + '</span></div>' +
      wearHtml + briefHtml + '</div>';
  }

  function rebuildOrdersDOM(line) {
    ordersRenderedLineId = line.id;
    el('ordersLineLabel').textContent = '第 ' + (line.index + 1) + ' 路';
    lineOrdersEl.innerHTML = VISIBLE_ORDER_CARDS.map(meta => {
      const c = line.orders.cards[meta.id];
      return '<div class="orderItem" data-ordercardbox="' + esc(meta.id) + '">' +
        '<label><input type="checkbox" data-lineorder="' + esc(meta.id) + '"' + (c && c.enabled ? ' checked' : '') + ' /> ' + esc(meta.label) + '</label>' +
        '<span class="orderMeta" data-ordercount="' + esc(meta.id) + '"></span></div>';
    }).join('') + '<div class="small muted" data-order-allcount></div>';
  }

  function renderOrders(line) {
    if (!line) return;
    if (ordersRenderedLineId !== line.id) rebuildOrdersDOM(line);
    for (const meta of VISIBLE_ORDER_CARDS) {
      const c = line.orders.cards[meta.id];
      if (!c) continue;
      const countEl = lineOrdersEl.querySelector('[data-ordercount="' + meta.id + '"]');
      if (countEl) {
        const txt = '触发 ' + c.triggerCount + ' 次' + (meta.id === 'strongReserve' ? ' · 保留 ' + c.holdCount + ' 次' : '') +
          (meta.oneShot && c.completed ? ' · 已完成' : '') + ' · ' + c.lastResult;
        if (countEl.textContent !== txt) countEl.textContent = txt;
      }
      const cb = lineOrdersEl.querySelector('input[data-lineorder="' + meta.id + '"]');
      if (cb && document.activeElement !== cb && cb.checked !== !!c.enabled) cb.checked = !!c.enabled;
    }
    const summaryEl = lineOrdersEl.querySelector('[data-order-allcount]');
    if (summaryEl) {
      summaryEl.textContent = '自动指令触发计数（第 ' + (line.index + 1) + ' 路）：' + VISIBLE_ORDER_CARDS.map(meta => {
        const c = line.orders.cards[meta.id];
        const shortName = meta.id === 'earlyGreedy' ? '单次指令' : (meta.id === 'strongReserve' ? '保留实验' : meta.label);
        return shortName + '=' + (c ? c.triggerCount : 0);
      }).join(' / ');
    }
  }

  function renderFeed() {
    if (feedFilterLineCount !== desk.lineCount) {
      const prev = feedLineSel.value || 'all';
      feedLineSel.innerHTML = '<option value="all">全部</option><option value="global">仅全桌摘要</option>' + desk.lines.map(l =>
        '<option value="' + esc(l.id) + '">第 ' + (l.index + 1) + ' 路</option>'
      ).join('');
      feedLineSel.value = prev === 'global' || desk.lines.some(l => l.id === prev) ? prev : 'all';
      feedFilterLineCount = desk.lineCount;
      lastFeedHtml = '';
    }

    const lineFilter = feedLineSel.value;
    const typeFilter = feedTypeSel.value;
    const items = desk.feed.slice().reverse().filter(it => {
      if (lineFilter === 'global' && !it.global) return false;
      if (lineFilter !== 'all' && lineFilter !== 'global' && (it.global || String(it.lineId) !== String(lineFilter))) return false;
      if (typeFilter === 'nonFallback') {
        const hasSugg = !!it.hasSuggestions;
        if (it.trigger === '兜底' && !it.alsoTrigger && !hasSugg) return false;
      }
      return true;
    }).slice(0, 100);

    const shownLatestForLine = new Set();
    const html = items.length ? items.map(it => {
      const isGlobal = !!it.global || it.lineIndex < 0;
      const lineNum = isGlobal ? 'all' : (it.lineId || (it.lineIndex + 1));
      const lineTag = isGlobal ? '[全桌]' : '[第 ' + lineNum + ' 路]';
      const trig = it.trigger + (it.alsoTrigger ? '+' + it.alsoTrigger : '');
      const ln = isGlobal ? null : desk.lines.find(l => l.id === String(it.lineId));
      const pts = Array.isArray(it.points) ? it.points.slice(0, 3) : [];
      let btnsHtml = '';
      const isFirstForLine = !shownLatestForLine.has(lineNum);
      shownLatestForLine.add(lineNum);
      if (ln && (isFirstForLine || it.trigger === '新建议')) {
        const suggs = ln.brief.suggestions();
        if (suggs.length) {
          btnsHtml = '<div class="feedBtns">' + suggs.map(s =>
            '<button type="button" data-feedapply="' + esc(s.id) + '" data-line="' + esc(ln.id) + '">照办：' + esc(s.text) + '</button>' +
            '<button type="button" data-desksnooze="' + esc(s.id) + '" data-line="' + esc(ln.id) + '">暂不</button>'
          ).join('') + '</div>';
        }
      }
      return '<div class="feedItem" data-feedline="' + esc(lineNum) + '">' +
        '<div class="feedItemHead"><span><span class="feedLineTag">' + esc(lineTag) + '</span> ' + esc(it.clock) + '（' + esc(trig) + '）</span>' +
        '<span class="feedClock">#' + it.seq + '</span></div>' +
        '<div class="feedSummary">' + esc(it.summary) + '</div>' +
        (pts.length ? '<ul class="feedPoints">' + pts.map(p => '<li>' + esc(p.text || '') + '</li>').join('') + '</ul>' : '') +
        btnsHtml + '</div>';
    }).join('') : '<div class="feedEmpty">' + (desk.feed.length === 0 ? '尚无简报（收工、回焦、夜间事件或全桌兜底时出现）' : '没有符合当前筛选条件的简报条目') + '</div>';

    el('feedCountLabel').textContent = '共 ' + desk.feed.length + ' 条 · 显示 ' + items.length + ' 条（最新在最上）';
    if (!feedPointer && html !== lastFeedHtml) {
      feedListEl.innerHTML = html;
      lastFeedHtml = html;
    }
  }

  function render(force) {
    if (!desk) return;
    const snap = desk.snapshot();

    const ovHtml = snap.lines.map((sl, i) => renderCard(desk.lines[i], sl)).join('');
    const selectInOverviewFocused = document.activeElement && overviewEl.contains(document.activeElement) && document.activeElement.tagName === 'SELECT';
    if (!overviewPointer && ovHtml !== lastOverviewHtml && (force || !selectInOverviewFocused)) {
      overviewEl.innerHTML = ovHtml;
      overviewEl.style.gridTemplateColumns = 'repeat(' + desk.lineCount + ', minmax(0, 1fr))';
      lastOverviewHtml = ovHtml;
    }

    if (lineCountSel.value !== String(desk.lineCount)) lineCountSel.value = String(desk.lineCount);
    if (lineCountSel.value !== String(desk.lineCount)) {
      lineCountSel.innerHTML = [2, 3, 4].map(n => '<option value="' + n + '"' + (n === desk.lineCount ? ' selected' : '') + '>' + n + ' 路</option>').join('');
      lineCountSel.value = String(desk.lineCount);
    }
    const sStr = String(desk.unattendedTimeScale);
    if ((sStr === '0.25' || sStr === '0.5') && scaleSel.value !== sStr) scaleSel.value = sStr;
    if (sharedPoolCb.checked !== !!desk.sharedRepairPool) sharedPoolCb.checked = !!desk.sharedRepairPool;
    if (nightProfileSel && document.activeElement !== nightProfileSel && desk.lines.length) {
      const npv = desk.lines[0].game.p.nightProfile || 'default';
      if (nightProfileSel.value !== npv) nightProfileSel.value = npv;
    }

    const f = focusedLine();
    if (!f) return;
    const titleTxt = '正在关注：第 ' + (f.index + 1) + ' 路（1×）' + (desk.browserUnfocused ? ' · 当前页面失焦推进中' : '');
    const ft = el('focusTitle');
    if (ft.textContent !== titleTxt) ft.textContent = titleTxt;

    const fg = f.game;
    const uh = '当前关注线追平状态：' + (fg.isUnfocused ? '失焦中' : '在线') + ' · 积压 ' + (fg.backlogGame || 0).toFixed(1) + ' 游戏秒 · ' +
      (fg.catchup ? '追平剩余 ' + fg.catchup.remainingGame.toFixed(1) + ' 游戏秒' : '无需补跑');
    const uhEl = el('unfocusHint');
    if (uhEl.textContent !== uh) uhEl.textContent = uh;

    if (typeof window.TDRender !== 'undefined' && !document.hidden) {
      window.TDRender.drawGame(fg, deskCanvas, 0);
      window.TDRender.drawStatusBar(fg, deskStatusCanvas);
    }

    renderOrders(f);
    renderFeed();
  }

  function onDeskRebuilt() {
    lastOverviewHtml = '';
    lastFeedHtml = '';
    ordersRenderedLineId = null;
    overviewEl.style.gridTemplateColumns = 'repeat(' + desk.lineCount + ', minmax(0, 1fr))';
    render(true);
    saveDeskConfig();
  }

  function resetAll() {
    const toRemove = [];
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && (k === LS_PARAMS || k.indexOf(LS_STORE_PREFIX) === 0)) toRemove.push(k);
      }
      for (const k of toRemove) {
        try { window.localStorage.removeItem(k); } catch (e) {}
      }
    } catch (e) {}
    feedLineSel.value = 'all';
    feedTypeSel.value = 'all';
    desk = new Desk({
      lineCount: DEFAULTS.lineCount,
      baseSeed: DEFAULTS.baseSeed,
      unattendedTimeScale: DEFAULTS.unattendedTimeScale,
      globalFallback: true,
      sharedRepairPool: false,
      focusedLineId: '1',
      autoPilot: true,
      persistStoreFactory,
      onLineParamsChange,
    });
    onDeskRebuilt();
    saveAllPersist();
    setMsg('已重置多线沙盘（单线页存档未动）');
  }

  lineCountSel.onchange = () => {
    const n = Number(lineCountSel.value);
    if (n === desk.lineCount) return;
    const keepFocus = desk.focusedLineId;
    desk.reset({ lineCount: n, focusedLineId: keepFocus });
    if (!desk.lines.some(l => l.id === desk.focusedLineId)) desk.setFocusedLine(desk.lines[0].id);
    else desk.setFocusedLine(desk.focusedLineId);
    onDeskRebuilt();
    saveAllPersist();
    setMsg('已切换为 ' + n + ' 路并重建各线本局（外观、学习桶、修复点与各路参数/姿态/指令配置已保留）');
  };

  nightProfileSel.onchange = () => {
    const v = nightProfileSel.value;
    if (!window.TDSimConst.NIGHT_PROFILES || !window.TDSimConst.NIGHT_PROFILES[v]) return;
    for (const l of desk.lines) l.game.p.nightProfile = v;
    setMsg('过夜安排已设为「' + window.TDSimConst.NIGHT_PROFILES[v].label + '」并应用到所有路（即改即存、不重开本局）');
    saveDeskConfig();
    render(true);
  };

  scaleSel.onchange = () => {
    const s = Number(scaleSel.value);
    desk.setUnattendedTimeScale(s);
    setMsg('非关注线推进倍率已设为 ' + formatScale(desk.unattendedTimeScale) + '×（沙盘实验设定）');
    saveDeskConfig();
    render(true);
  };

  sharedPoolCb.onchange = () => {
    const checked = sharedPoolCb.checked;
    const ok = checked ? desk.enableSharedPool(SHARED_POOL_INIT) : desk.disableSharedPool();
    if (!ok) { render(true); return; }
    onDeskRebuilt();
    if (!checked) saveAllPersist();
    saveDeskConfig();
    setMsg(checked
      ? '已开启共享修复点池（初值 ' + SHARED_POOL_INIT + ' 点，重开各线本局，外观与学习桶已保留）'
      : '已关闭共享修复点池，各线已恢复进入前的独立修复点');
  };

  // pointer 守卫解除后的刷新放到 setTimeout(0)：浏览器先派发 pointerup 再派发 click，
  // 同一任务内重建 DOM 会让 click 落到已被替换的节点上，延迟一帧即可保住真实点击
  function scheduleDeferredRender() {
    setTimeout(() => { render(true); }, 0);
  }

  function clearPointerGuards(renderNow) {
    if (!overviewPointer && !feedPointer) return;
    overviewPointer = false;
    feedPointer = false;
    if (renderNow) render(true); else scheduleDeferredRender();
  }

  overviewEl.addEventListener('pointerdown', () => { overviewPointer = true; });
  feedListEl.addEventListener('pointerdown', () => { feedPointer = true; });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => {
    overviewEl.addEventListener(type, () => {
      if (!overviewPointer) return;
      overviewPointer = false;
      scheduleDeferredRender();
    });
    feedListEl.addEventListener(type, () => {
      if (!feedPointer) return;
      feedPointer = false;
      scheduleDeferredRender();
    });
  });

  window.addEventListener('blur', () => { clearPointerGuards(true); });

  el('btnDeskReset').onclick = () => { resetAll(); };

  el('btnSimAway').onclick = () => {
    const t0 = performance.now();
    desk.tick(3600, { browserUnfocused: true });
    const resumedCount = desk.setBrowserUnfocused(false);
    const elapsed = Math.round(performance.now() - t0);
    setMsg('模拟切走标签 1 小时已完成：' + resumedCount + ' 路各执行一次回焦结算（模拟耗时 ' + elapsed + ' ms），回焦简报见汇总流');
    saveDeskConfig();
    saveAllPersist();
    render(true);
  };

  function snoozeBriefSuggestion(lineId, suggestionId) {
    const line = desk.lines.find(l => l.id === String(lineId));
    const ok = line ? line.brief.snooze(suggestionId) : false;
    setMsg(ok
      ? '第 ' + lineId + ' 路已暂不提示该建议（条件变化后可再次提示）'
      : '第 ' + lineId + ' 路该建议当前不可暂不');
    render(true);
    return ok;
  }

  overviewEl.onclick = e => {
    const sb = e.target.closest('[data-desksnooze]');
    if (sb && overviewEl.contains(sb)) {
      snoozeBriefSuggestion(sb.dataset.line || desk.focusedLineId, sb.dataset.desksnooze);
      return;
    }
    const fb = e.target.closest('[data-focusline]');
    if (fb && overviewEl.contains(fb)) {
      const id = fb.dataset.focusline;
      desk.setFocusedLine(id);
      saveDeskConfig();
      setMsg('已切换关注：第 ' + id + ' 路（1×），其余路按 ' + formatScale(desk.unattendedTimeScale) + '× 推进');
      render(true);
      return;
    }
    const ab = e.target.closest('[data-deskapply]');
    if (ab && overviewEl.contains(ab)) {
      const lineId = ab.dataset.line || desk.focusedLineId;
      const ok = desk.applyBriefSuggestion(lineId, ab.dataset.deskapply);
      setMsg(ok
        ? '第 ' + lineId + ' 路已照办建议（仅打开该线对应实验开关）'
        : '第 ' + lineId + ' 路照办未生效：该建议已开启或条件不再成立');
      saveDeskConfig();
      render(true);
    }
  };

  overviewEl.onchange = e => {
    const sel = e.target.closest('[data-linestrategy]');
    if (!sel || !overviewEl.contains(sel)) return;
    const lineId = sel.dataset.linestrategy;
    const val = sel.value;
    const line = desk.lines.find(l => l.id === String(lineId));
    const r = desk.setLineStrategy(lineId, val);
    if (!r || r.ok === false) {
      if (line) sel.value = line.game.strategy;
      setMsg('第 ' + lineId + ' 路姿态切换失败：' + ((r && r.reason) || '条件不足'));
    } else {
      setMsg('第 ' + lineId + ' 路姿态已切换为「' + val + '」（扣 1 储备并记学习桶）');
    }
    saveDeskConfig();
    render(true);
  };

  lineActionsEl.onclick = e => {
    const actBtn = e.target.closest('[data-lineact]');
    if (actBtn) {
      const action = actBtn.dataset.lineact;
      const lineId = desk.focusedLineId;
      const r = desk.manualOperation(lineId, action);
      setMsg(r && r.ok
        ? ('第 ' + lineId + ' 路手动' + action + '成功：' + (r.note || '已执行') + '（扣 1 储备并记学习桶）')
        : ('第 ' + lineId + ' 路手动' + action + '未执行：' + ((r && r.reason) || '条件不足')));
      saveDeskConfig();
      saveAllPersist();
      render(true);
      return;
    }
    const rpBtn = e.target.closest('[data-rpact]');
    if (rpBtn) {
      const kind = rpBtn.dataset.rpact;
      const lineId = desk.focusedLineId;
      let r;
      if (kind === 'use') {
        const m = el('deskRepairModule').value;
        r = desk.useRepairPoint(lineId, m);
        setMsg(r && r.ok
          ? ('第 ' + lineId + ' 路用修复点修「' + m + '」成功（剩余修复点 ' + lineRpText() + '）')
          : ('第 ' + lineId + ' 路用修复点失败：' + ((r && r.reason) || '不可用')));
      } else {
        r = desk.buyRepairPoint(lineId);
        setMsg(r && r.ok
          ? ('第 ' + lineId + ' 路购买修复点成功（当前修复点 ' + lineRpText() + '）')
          : ('第 ' + lineId + ' 路购买修复点失败：' + ((r && r.reason) || '条件不足')));
      }
      saveDeskConfig();
      saveAllPersist();
      render(true);
    }
  };

  function lineRpText() {
    return desk.sharedRepairPool ? String(desk.sharedRepair) : String(focusedLine().game.getTotalRepairPoints());
  }

  lineOrdersEl.onchange = e => {
    const cb = e.target.closest('[data-lineorder]');
    if (!cb) return;
    const f = focusedLine();
    f.orders.setEnabled(cb.dataset.lineorder, cb.checked);
    setMsg('第 ' + (f.index + 1) + ' 路自动指令「' + cb.dataset.lineorder + '」已' + (cb.checked ? '启用' : '关闭'));
    saveDeskConfig();
    render(true);
  };

  feedLineSel.onchange = () => { lastFeedHtml = ''; render(true); };
  feedTypeSel.onchange = () => { lastFeedHtml = ''; render(true); };

  feedListEl.onclick = e => {
    const sb = e.target.closest('[data-desksnooze]');
    if (sb && feedListEl.contains(sb)) {
      snoozeBriefSuggestion(sb.dataset.line, sb.dataset.desksnooze);
      return;
    }
    const btn = e.target.closest('[data-feedapply]');
    if (!btn || !feedListEl.contains(btn)) return;
    const lineId = btn.dataset.line;
    const ok = desk.applyBriefSuggestion(lineId, btn.dataset.feedapply);
    setMsg(ok
      ? '第 ' + lineId + ' 路已照办汇总流中的建议（仅改该线开关）'
      : '第 ' + lineId + ' 路该建议已不可照办（已开启或条件消失）');
    saveDeskConfig();
    render(true);
  };

  broadcastBarEl.onclick = e => {
    const btn = e.target.closest('[data-bcast]');
    if (!btn || !broadcastBarEl.contains(btn)) return;
    const action = btn.dataset.bcast;
    const opts = btn.dataset.bstrategy ? { strategy: btn.dataset.bstrategy } : {};
    const r = desk.broadcast(action, opts);
    const skipCount = desk.lines.length - r.okCount;
    const detail = (r.results || []).filter(x => !x.ok).map(x => '第 ' + x.lineId + ' 路：' + (x.reason || '条件不足')).join('；');
    setMsg('全线指令结果：' + r.okCount + ' 路执行成功，' + skipCount + ' 路跳过（不整体回滚）' + (detail ? '。' + detail : ''));
    saveDeskConfig();
    saveAllPersist();
    render(true);
  };

  function handleVisibility(isHidden, nowMs = Date.now()) {
    const hidden = typeof isHidden === 'boolean' ? isHidden : document.hidden;
    if (hidden) {
      if (!wasHidden) {
        const dtMs = lastTickAt ? nowMs - lastTickAt : 0;
        if (dtMs > 0) desk.tick(dtMs / 1000);
        desk.setBrowserUnfocused(true);
        wasHidden = true;
      }
      lastTickAt = nowMs;
      return;
    }
    if (wasHidden) {
      const elapsedSec = Math.max(0, Math.min(6 * 3600, (nowMs - lastTickAt) / 1000));
      if (elapsedSec > 0) desk.tick(elapsedSec, { browserUnfocused: true });
      desk.setBrowserUnfocused(false);
      wasHidden = false;
    }
    lastTickAt = nowMs;
    render(true);
  }

  function tickLoop() {
    const now = Date.now();
    const dtRaw = lastTickAt ? (now - lastTickAt) / 1000 : 0.1;
    if (document.hidden) {
      if (!wasHidden) handleVisibility(true, now);
      else desk.tick(dtRaw > 0 ? dtRaw : 0.01, { browserUnfocused: true });
      if (now - lastSaveAt >= 1000) { lastSaveAt = now; saveDeskConfig(); }
      lastTickAt = now;
      return;
    }
    if (wasHidden) handleVisibility(false, now);
    else desk.tick(dtRaw > 0 ? dtRaw : 0.01);
    lastTickAt = now;
    if (now - lastSaveAt >= 1000) {
      lastSaveAt = now;
      saveDeskConfig();
      saveAllPersist();
    }
    render(false);
  }

  document.addEventListener('visibilitychange', () => {
    handleVisibility(document.hidden);
  });

  document.addEventListener('visibilitychange', () => {
    clearPointerGuards(true);
  });

  window.addEventListener('beforeunload', () => {
    saveDeskConfig();
    saveAllPersist();
  });

  window.__tdDeskDebug = {
    get desk() { return desk; },
    stop() {
      if (timerId !== null) { clearInterval(timerId); timerId = null; }
      lastTickAt = 0;
    },
    start() {
      if (timerId === null) {
        lastTickAt = Date.now();
        lastSaveAt = Date.now();
        timerId = setInterval(tickLoop, 100);
      }
    },
    tick(sec, opts) {
      desk.tick(sec, opts || {});
      render(true);
    },
    render() {
      render(true);
    },
    save() {
      saveDeskConfig();
      saveAllPersist();
    },
    handleVisibility(isHidden, nowMs) {
      handleVisibility(isHidden, nowMs);
    },
    resetAll() {
      resetAll();
    }
  };

  desk = createDeskFromSaved(loadSavedConfig());
  desk.setFocusedLine(desk.focusedLineId);
  onDeskRebuilt();
  window.__tdDeskDebug.start();
})();
