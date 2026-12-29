/* 自走棋麻将 · 网页前端（依赖 sim-const.js / sim-mahjong.js，纯本地零依赖） */
(function () {
  'use strict';

  const M = window.TDSimMahjong;
  const C = window.TDSimConst;
  if (!M || !C) throw new Error('自走棋麻将核心未加载');

  const LW = M.LOGIC_W, LH = M.LOGIC_H;
  const SLOTS = M.BOARD_SLOTS;
  const PATH = C.PATH_POINTS;
  const SERIF = '"Songti SC", STSong, "Noto Serif CJK SC", serif';
  const LS = { tutorial: 'mj-tutorial-seen-v1', save: 'mj-run-save-v1', best: 'mj-best-v1' };
  const $ = function (id) { return document.getElementById(id); };
  const r1 = function (v) { return Math.round(v * 10) / 10; };

  /* ================= 运行状态 ================= */

  let game = null;
  let speed = 1;
  let paused = false;
  let selectedUid = null;
  let hoverSlot = -1;
  let soundOn = true;
  let audio = null;
  let helpOpen = false;
  let helpStep = 0;
  let tutorialDone = false;
  let saveOpen = false;
  let levelLater = false;
  let lastXpFxAt = 0;
  let gameoverToken = null;
  let bestBefore = null;
  let lastSnapshot = null;
  let lastEnemyPos = new Map();
  let prevEnemyHp = new Map();
  let shakeUntil = 0;
  let gateFlashUntil = 0;
  let lifeFlashEnd = 0;
  let huHideTimer = 0;
  let restartArmedAt = 0;
  let restartTimer = 0;
  let lastSkillSfx = 0;
  let lastSaveTs = 0;
  let lastTs = 0;
  let accReal = 0;
  let rafId = 0;
  const expandedFans = {};
  const sigs = {};

  /* ================= 存储 ================= */

  function readLS(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function writeLS(key, val) {
    try { window.localStorage.setItem(key, val); } catch (e) { /* 隐私模式下写满不影响游戏 */ }
  }
  function removeLS(key) {
    try { window.localStorage.removeItem(key); } catch (e) { /* ignore */ }
  }

  function saveRun() {
    if (!game) return;
    if (game.phase === 'gameover') { removeLS(LS.save); return; }
    try { writeLS(LS.save, game.serialize()); } catch (e) { /* ignore */ }
  }

  function loadBest() {
    let best = { bestStage: 0, bestFan: 0, bestHuDamage: 0, wins: 0, runs: 0 };
    try {
      const raw = readLS(LS.best);
      if (raw) best = Object.assign(best, JSON.parse(raw) || {});
    } catch (e) { /* ignore */ }
    return best;
  }

  /* ================= 牌面 SVG（纯函数） ================= */

  const TONG_LAYOUTS = {
    2: [[0.5, 0.26], [0.5, 0.74]],
    3: [[0.26, 0.22], [0.5, 0.5], [0.74, 0.78]],
    4: [[0.28, 0.26], [0.72, 0.26], [0.28, 0.74], [0.72, 0.74]],
    5: [[0.26, 0.2], [0.74, 0.2], [0.5, 0.5], [0.26, 0.8], [0.74, 0.8]],
    6: [[0.26, 0.18], [0.74, 0.18], [0.26, 0.5], [0.74, 0.5], [0.26, 0.82], [0.74, 0.82]],
    7: [[0.5, 0.14], [0.24, 0.42], [0.5, 0.42], [0.76, 0.42], [0.24, 0.78], [0.5, 0.78], [0.76, 0.78]],
    8: [[0.3, 0.13], [0.7, 0.13], [0.3, 0.37], [0.7, 0.37], [0.3, 0.63], [0.7, 0.63], [0.3, 0.87], [0.7, 0.87]],
    9: [[0.22, 0.15], [0.5, 0.15], [0.78, 0.15], [0.22, 0.5], [0.5, 0.5], [0.78, 0.5], [0.22, 0.85], [0.5, 0.85], [0.78, 0.85]]
  };

  function tongSVG(rank) {
    const head = '<svg viewBox="0 0 64 84" preserveAspectRatio="xMidYMid meet">';
    if (rank === 1) {
      return head +
        '<circle cx="32" cy="42" r="26" fill="#FCF8EE" stroke="#C0392B" stroke-width="5"/>' +
        '<circle cx="32" cy="42" r="18.5" fill="#FCF8EE" stroke="#C0392B" stroke-width="2.4"/>' +
        '<circle cx="32" cy="42" r="12" fill="#2E7D52"/>' +
        '<circle cx="32" cy="42" r="5.6" fill="#FCF8EE" stroke="#1F5A3B" stroke-width="1.8"/>' +
        '<circle cx="27" cy="36" r="2.6" fill="rgba(255,255,255,0.5)"/>' +
        '</svg>';
    }
    const pts = TONG_LAYOUTS[rank] || TONG_LAYOUTS[9];
    const colors = ['#C0392B', '#2E7D52', '#2C5F8A'];
    const rr = pts.length <= 4 ? 8.6 : pts.length <= 6 ? 7.6 : 6.4;
    let body = '';
    for (let i = 0; i < pts.length; i += 1) {
      const cx = 7 + pts[i][0] * 50;
      const cy = 8 + pts[i][1] * 68;
      const col = colors[i % 3];
      body += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + rr + '" fill="#FCF8EE" stroke="' + col + '" stroke-width="2.6"/>' +
        '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (rr * 0.4).toFixed(1) + '" fill="' + col + '"/>';
    }
    return head + body + '</svg>';
  }

  function bambooBar(x, y, w, h) {
    const rx = w / 2;
    return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="' + rx.toFixed(1) + '" fill="#2E8B62"/>' +
      '<rect x="' + (x + w * 0.3).toFixed(1) + '" y="' + (y + 1.5).toFixed(1) + '" width="' + (w * 0.2).toFixed(1) + '" height="' + (h - 3).toFixed(1) + '" rx="' + (w * 0.1).toFixed(1) + '" fill="rgba(255,255,255,0.26)"/>' +
      '<line x1="' + (x + 1).toFixed(1) + '" y1="' + (y + h * 0.34).toFixed(1) + '" x2="' + (x + w - 1).toFixed(1) + '" y2="' + (y + h * 0.34).toFixed(1) + '" stroke="#1D5E40" stroke-width="1.3"/>' +
      '<line x1="' + (x + 1).toFixed(1) + '" y1="' + (y + h * 0.7).toFixed(1) + '" x2="' + (x + w - 1).toFixed(1) + '" y2="' + (y + h * 0.7).toFixed(1) + '" stroke="#1D5E40" stroke-width="1.3"/>';
  }

  function tiaoSVG(rank) {
    const head = '<svg viewBox="0 0 64 84" preserveAspectRatio="xMidYMid meet">';
    if (rank === 1) {
      return head +
        '<rect x="26" y="12" width="12" height="58" rx="6" fill="#2E8B62"/>' +
        '<rect x="29.4" y="14" width="3.4" height="54" rx="1.7" fill="rgba(255,255,255,0.3)"/>' +
        '<line x1="26" y1="30" x2="38" y2="30" stroke="#1D5E40" stroke-width="1.6"/>' +
        '<line x1="26" y1="52" x2="38" y2="52" stroke="#1D5E40" stroke-width="1.6"/>' +
        '<path d="M32 22 C22 16 14 10 11 5" fill="none" stroke="#27905C" stroke-width="3.2" stroke-linecap="round"/>' +
        '<path d="M32 44 C42 38 50 30 53 24" fill="none" stroke="#27905C" stroke-width="3.2" stroke-linecap="round"/>' +
        '<path d="M12 6 C18 8 22 11 25 15 C19 15 14 12 12 6 Z" fill="#3BA96C"/>' +
        '<path d="M52 25 C46 27 42 30 39 34 C45 34 50 31 52 25 Z" fill="#3BA96C"/>' +
        '<circle cx="32" cy="8" r="3.4" fill="#C0392B"/>' +
        '</svg>';
    }
    const pts = TONG_LAYOUTS[rank] || TONG_LAYOUTS[9];
    const n = pts.length;
    const w = n <= 3 ? 12 : n <= 6 ? 9.5 : 8;
    const h = n <= 3 ? 30 : n <= 6 ? 21 : 16;
    let body = '';
    for (let i = 0; i < pts.length; i += 1) {
      const cx = 7 + pts[i][0] * 50;
      const cy = 8 + pts[i][1] * 68;
      body += bambooBar(cx - w / 2, cy - h / 2, w, h);
    }
    return head + body + '</svg>';
  }

  function blankSVG() {
    return '<svg viewBox="0 0 64 84" preserveAspectRatio="xMidYMid meet">' +
      '<rect x="9" y="11" width="46" height="62" rx="5" fill="none" stroke="#2C5F8A" stroke-width="3.2"/>' +
      '<rect x="14.5" y="16.5" width="35" height="51" rx="3.4" fill="none" stroke="#2C5F8A" stroke-width="1.4"/>' +
      '<path d="M9 30 L14.5 30 M9 54 L14.5 54 M55 30 L49.5 30 M55 54 L49.5 54" stroke="#2C5F8A" stroke-width="2"/>' +
      '</svg>';
  }

  function tileFaceHTML(v) {
    if (v.id === -1 || v.suit === 'special') {
      return '<div class="mj-face laiziFace"><span class="laiziChar">癞</span><span class="laiziTag">百搭升星</span></div>';
    }
    if (v.suit === 'wan') {
      return '<div class="mj-face wanFace"><span class="wanNum">' + v.faceText.slice(0, 1) + '</span><span class="wanChar">萬</span></div>';
    }
    if (v.suit === 'tong') return '<div class="mj-face tongFace">' + tongSVG(v.rank) + '</div>';
    if (v.suit === 'tiao') return '<div class="mj-face tiaoFace">' + tiaoSVG(v.rank) + '</div>';
    if (v.suit === 'feng') {
      return '<div class="mj-face fengFace"><span class="fengMark">風</span><span class="fengChar">' + v.faceText + '</span></div>';
    }
    if (v.id === 33) return '<div class="mj-face blankFace">' + blankSVG() + '</div>';
    const zhong = v.id === 31;
    return '<div class="mj-face jianFace"><span class="jianChar ' + (zhong ? 'zhong' : 'fa') + '">' + (zhong ? '中' : '发') + '</span></div>';
  }

  function tileHTML(v, opts) {
    opts = opts || {};
    const cls = ['mj-tile', 'suit-' + (v.suit || 'wan'), 'cost-' + (v.cost || 0)];
    if (opts.size === 'mid') cls.push('mid');
    if (opts.size === 'mini') cls.push('mini');
    if (v.id === -1) cls.push('is-laizi');
    if (opts.selected) cls.push('selected');
    if (opts.mergeHint) cls.push('merge-hint');
    if (v.star >= 4) cls.push('star4');
    const attrs = [];
    if (opts.uid !== undefined && opts.uid !== null) attrs.push('data-uid="' + opts.uid + '"');
    if (opts.benchIndex !== undefined && opts.benchIndex !== null) attrs.push('data-bench-index="' + opts.benchIndex + '"');
    if (opts.title) attrs.push('title="' + opts.title.replace(/"/g, '') + '"');
    const cost = v.cost > 0 ? '<span class="mj-cost cost' + v.cost + '">' + v.cost + '</span>' : '';
    const stars = (v.id >= 0 && v.star > 0) ? '<span class="mj-stars">' + '★'.repeat(Math.min(4, v.star)) + '</span>' : '';
    const dot = opts.mergeDot ? '<span class="mergeDot"></span>' : '';
    return '<div class="' + cls.join(' ') + '" ' + attrs.join(' ') + '>' + cost + dot + tileFaceHTML(v) + stars + '</div>';
  }

  function defView(id, star, faceOverride) {
    const d = M.TILE_DEFS.find(function (x) { return x.id === id; }) || M.LAIZI_DEF;
    return {
      uid: 0, id: d.id, name: d.name, faceText: faceOverride || d.faceText, suit: d.suit, rank: d.rank,
      star: star || 1, tiles: star || 1, cost: d.cost, role: d.role, skillName: d.skillName,
      mana: 0, effDmg: d.dmg, effRate: d.rate, sellPrice: d.cost * (star || 1)
    };
  }

  /* ================= 音效（Web Audio 纯合成） ================= */

  function ensureAudio() {
    if (!soundOn) return null;
    try {
      if (!audio) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audio = new AC();
      }
      if (audio.state === 'suspended' && audio.resume) audio.resume().catch(function () {});
      return audio;
    } catch (e) { return null; }
  }

  function tone(freq, dur, type, gain, at, glideTo) {
    try {
      const ac = ensureAudio();
      if (!ac) return;
      const t0 = ac.currentTime + (at || 0);
      const osc = ac.createOscillator();
      const gn = ac.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, freq), t0);
      if (glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), t0 + dur);
      gn.gain.setValueAtTime(0.0001, t0);
      gn.gain.exponentialRampToValueAtTime(Math.max(0.0003, gain || 0.08), t0 + 0.012);
      gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gn);
      gn.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (e) { /* 音效失败不中断游戏 */ }
  }

  function sfxClick() { tone(660, 0.05, 'triangle', 0.035); }
  function sfxBuy() { tone(520, 0.07, 'triangle', 0.06); tone(780, 0.1, 'triangle', 0.045, 0.06); }
  function sfxMerge() {
    tone(392, 0.1, 'triangle', 0.07);
    tone(523, 0.1, 'triangle', 0.07, 0.08);
    tone(784, 0.16, 'triangle', 0.065, 0.16);
  }
  function sfxPlace() { tone(300, 0.08, 'sine', 0.05); tone(450, 0.1, 'sine', 0.03, 0.05); }
  function sfxDeny() { tone(170, 0.14, 'square', 0.035); }
  function sfxSell() { tone(430, 0.09, 'triangle', 0.04); }
  function sfxSkill() {
    const nowMs = performance.now();
    if (nowMs - lastSkillSfx < 90) return;
    lastSkillSfx = nowMs;
    tone(880, 0.1, 'triangle', 0.03);
    tone(1170, 0.08, 'sine', 0.018, 0.05);
  }
  function sfxHu() {
    tone(110, 1.3, 'sine', 0.14);
    tone(164, 1.0, 'sine', 0.08, 0.04);
    tone(523, 0.16, 'triangle', 0.07, 0.02);
    tone(659, 0.16, 'triangle', 0.07, 0.14);
    tone(784, 0.18, 'triangle', 0.07, 0.26);
    tone(1046, 0.42, 'triangle', 0.08, 0.38);
  }
  function sfxLeak() {
    tone(120, 0.34, 'sawtooth', 0.055, 0, 58);
    tone(72, 0.4, 'sine', 0.05);
  }
  function sfxWin() {
    [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.13, 'triangle', 0.055, i * 0.11); });
  }
  function sfxLose() {
    [330, 262, 196].forEach(function (f, i) { tone(f, 0.2, 'sine', 0.05, i * 0.16); });
  }
  function sfxRelic() {
    tone(660, 0.12, 'triangle', 0.06);
    tone(880, 0.12, 'triangle', 0.06, 0.1);
    tone(1320, 0.24, 'triangle', 0.05, 0.2);
  }
  function sfxGang() {
    tone(196, 0.5, 'sine', 0.1);
    tone(392, 0.4, 'triangle', 0.06, 0.05);
    tone(784, 0.5, 'triangle', 0.05, 0.12);
  }

  /* ================= 效果池 ================= */

  const FX_CAP = 120;
  const NUM_CAP = 80;
  const FX = { shots: [], rings: [], parts: [], nums: [] };

  function fxClear() {
    FX.shots.length = 0;
    FX.rings.length = 0;
    FX.parts.length = 0;
    FX.nums.length = 0;
  }

  function pushShot(from, to, style) {
    if (FX.shots.length >= FX_CAP) FX.shots.shift();
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    FX.shots.push({
      x1: from.x, y1: from.y, x2: to.x, y2: to.y, t: 0,
      dur: style.dur || 0.16, color: style.color || '#FFC46A', w: style.w || 3,
      kind: style.kind || 'line', arc: style.arc === undefined ? dist * 0.2 : style.arc
    });
  }

  function pushRing(x, y, r0, r1, color, dur, w) {
    if (FX.rings.length >= FX_CAP) FX.rings.shift();
    FX.rings.push({ x: x, y: y, r0: r0, r1: r1, color: color, dur: dur || 0.4, w: w || 2.4, t: 0 });
  }

  function pushParticles(x, y, n, color, spd) {
    for (let i = 0; i < n; i += 1) {
      if (FX.parts.length >= FX_CAP) FX.parts.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = (spd || 90) * (0.35 + Math.random() * 0.9);
      const size = 2 + Math.random() * 3;
      FX.parts.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, t: 0,
        dur: 0.5 + Math.random() * 0.5, color: color, size: size
      });
    }
  }

  function pushNum(x, y, text, size, color) {
    if (FX.nums.length >= NUM_CAP) FX.nums.shift();
    FX.nums.push({ x: x, y: y, t: 0, dur: 0.9, text: text, size: size || 12, color: color || 'rgba(250,244,232,0.95)' });
  }

  function stepFx(dt) {
    const groups = [FX.shots, FX.rings, FX.parts, FX.nums];
    for (let g = 0; g < groups.length; g += 1) {
      const arr = groups[g];
      for (let i = arr.length - 1; i >= 0; i -= 1) {
        arr[i].t += dt;
        if (arr[i].t >= arr[i].dur) arr.splice(i, 1);
      }
    }
  }

  /* ================= 画布 ================= */

  const canvas = $('boardCanvas');
  const ctx = canvas.getContext('2d');
  let dpr = 1;

  function resizeCanvas() {
    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.round(LW * dpr);
    canvas.height = Math.round(LH * dpr);
  }

  function rrect(c, x, y, w, h, r) {
    const rr = Math.min(r, Math.min(w, h) / 2);
    c.beginPath();
    if (typeof c.roundRect === 'function') c.roundRect(x, y, w, h, rr);
    else {
      c.moveTo(x + rr, y);
      c.lineTo(x + w - rr, y);
      c.quadraticCurveTo(x + w, y, x + w, y + rr);
      c.lineTo(x + w, y + h - rr);
      c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
      c.lineTo(x + rr, y + h);
      c.quadraticCurveTo(x, y + h, x, y + h - rr);
      c.lineTo(x, y + rr);
      c.quadraticCurveTo(x, y, x + rr, y);
      c.closePath();
    }
  }

  function pathStroke(c, w, style) {
    c.beginPath();
    for (let i = 0; i < PATH.length; i += 1) {
      const x = PATH[i][0] * LW, y = PATH[i][1] * LH;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.lineWidth = w;
    c.strokeStyle = style;
    c.stroke();
  }

  function drawFloor(c, now, heat, pulse) {
    const base = c.createLinearGradient(0, 0, LW * 0.5, LH);
    base.addColorStop(0, '#1e1712');
    base.addColorStop(0.48, '#2a1e16');
    base.addColorStop(1, '#181310');
    c.fillStyle = base;
    c.fillRect(0, 0, LW, LH);

    const bw = 98, bh = 42;
    for (let row = 0; row * bh < LH + bh; row += 1) {
      const off = (row % 2) * (bw / 2);
      for (let col = -1; col * bw < LW + bw; col += 1) {
        const x = col * bw + off;
        const y = row * bh;
        const k = ((row * 7 + col * 11) % 5) / 5;
        c.fillStyle = 'rgba(' + Math.round(126 + k * 24) + ',' + Math.round(92 + k * 18) + ',' + Math.round(66 + k * 12) + ',0.055)';
        c.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        c.strokeStyle = 'rgba(240,178,78,0.045)';
        c.lineWidth = 1;
        c.strokeRect(x + 2.5, y + 2.5, bw - 5, bh - 5);
      }
    }

    const g1 = c.createRadialGradient(LW * 0.13, LH * 0.2, 8, LW * 0.13, LH * 0.2, LW * 0.4);
    g1.addColorStop(0, 'rgba(255,152,64,' + (0.12 + 0.08 * heat + 0.03 * pulse) + ')');
    g1.addColorStop(1, 'rgba(255,152,64,0)');
    c.fillStyle = g1;
    c.fillRect(0, 0, LW, LH);

    const g2 = c.createRadialGradient(LW * 0.95, LH * 0.55, 6, LW * 0.95, LH * 0.55, LW * 0.34);
    g2.addColorStop(0, 'rgba(214,80,52,' + (0.1 + 0.09 * heat) + ')');
    g2.addColorStop(1, 'rgba(214,80,52,0)');
    c.fillStyle = g2;
    c.fillRect(0, 0, LW, LH);

    const vg = c.createRadialGradient(LW * 0.5, LH * 0.5, LH * 0.24, LW * 0.5, LH * 0.5, LW * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.68)');
    c.fillStyle = vg;
    c.fillRect(0, 0, LW, LH);
  }

  function drawPath(c, now, pulse) {
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    pathStroke(c, 46, 'rgba(14,10,8,0.5)');
    pathStroke(c, 36, 'rgba(66,46,34,0.92)');
    pathStroke(c, 26, 'rgba(104,72,48,0.8)');
    pathStroke(c, 16, 'rgba(146,100,58,0.44)');
    c.shadowColor = 'rgba(255,158,70,' + (0.28 + 0.5 * pulse) + ')';
    c.shadowBlur = 16;
    pathStroke(c, 6.5, 'rgba(255,206,142,0.34)');
    c.shadowBlur = 0;

    for (let i = 8; i < PATH.length - 8; i += 12) {
      const p0 = PATH[i - 1], p1 = PATH[i + 1], p = PATH[i];
      const dx = (p1[0] - p0[0]) * LW, dy = (p1[1] - p0[1]) * LH;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const cx = p[0] * LW, cy = p[1] * LH;
      c.strokeStyle = 'rgba(22,16,12,0.5)';
      c.lineWidth = 1.7;
      c.beginPath();
      c.moveTo(cx + nx * 11, cy + ny * 11);
      c.lineTo(cx - nx * 11, cy - ny * 11);
      c.stroke();
    }
    c.restore();
  }

  function drawMouth(c, now) {
    const p = PATH[0];
    const x = p[0] * LW, y = p[1] * LH;
    const g = c.createRadialGradient(x, y - 4, 3, x, y - 4, 72);
    g.addColorStop(0, 'rgba(255,196,120,0.5)');
    g.addColorStop(0.45, 'rgba(240,140,62,0.16)');
    g.addColorStop(1, 'rgba(240,140,62,0)');
    c.fillStyle = g;
    c.fillRect(x - 80, y - 84, 160, 160);

    c.fillStyle = '#3a2a1e';
    c.beginPath();
    c.moveTo(x - 27, y + 24);
    c.lineTo(x - 27, y - 8);
    c.quadraticCurveTo(x - 27, y - 31, x, y - 31);
    c.quadraticCurveTo(x + 27, y - 31, x + 27, y - 8);
    c.lineTo(x + 27, y + 24);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(240,178,78,0.5)';
    c.lineWidth = 2;
    c.stroke();

    const flick = 0.55 + 0.35 * Math.sin(now / 160);
    c.fillStyle = 'rgba(255,170,76,' + flick + ')';
    c.beginPath();
    c.moveTo(x - 13, y + 18);
    c.quadraticCurveTo(x - 6, y + 4, x, y - 12);
    c.quadraticCurveTo(x + 8, y + 2, x + 13, y + 18);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(255,236,190,' + flick * 0.9 + ')';
    c.beginPath();
    c.moveTo(x - 5, y + 16);
    c.quadraticCurveTo(x, y + 2, x + 2, y + 14);
    c.closePath();
    c.fill();

    c.textAlign = 'center';
    c.font = '600 13px ' + SERIF;
    c.fillStyle = '#FFD08A';
    c.fillText('窑口', x, y + 43);
  }

  function drawGate(c, now) {
    const p = PATH[PATH.length - 1];
    const gx = p[0] * LW, gy = p[1] * LH;
    const top = gy - 104, bot = gy + 100;
    const wallX = gx + 8;
    const wallW = Math.max(34, LW - wallX - 8);

    const flash = Math.max(0, gateFlashUntil - now) / 620;
    if (flash > 0) {
      const fg = c.createRadialGradient(gx, gy, 4, gx, gy, 128);
      fg.addColorStop(0, 'rgba(255,70,48,' + (0.85 * flash) + ')');
      fg.addColorStop(0.5, 'rgba(212,60,40,' + (0.35 * flash) + ')');
      fg.addColorStop(1, 'rgba(212,60,40,0)');
      c.fillStyle = fg;
      c.fillRect(gx - 140, gy - 140, 280, 280);
    }

    const warm = c.createRadialGradient(gx + 4, gy, 6, gx + 4, gy, 96);
    warm.addColorStop(0, 'rgba(255,170,90,0.34)');
    warm.addColorStop(1, 'rgba(255,170,90,0)');
    c.fillStyle = warm;
    c.fillRect(gx - 100, gy - 120, 220, 240);

    const body = c.createLinearGradient(wallX, 0, wallX + wallW, 0);
    body.addColorStop(0, '#463122');
    body.addColorStop(0.55, '#33241a');
    body.addColorStop(1, '#241a14');
    c.fillStyle = body;
    c.fillRect(wallX, top, wallW, bot - top);

    c.strokeStyle = 'rgba(232,162,75,0.16)';
    c.lineWidth = 1;
    for (let y = top + 18; y < bot; y += 22) {
      c.beginPath();
      c.moveTo(wallX, y);
      c.lineTo(wallX + wallW, y);
      c.stroke();
    }
    for (let x = wallX + 14; x < wallX + wallW; x += 20) {
      c.beginPath();
      c.moveTo(x, top);
      c.lineTo(x, bot);
      c.stroke();
    }

    c.fillStyle = '#3d2b1e';
    for (let i = 0; i < 4; i += 1) c.fillRect(wallX + i * 16, top - 12, 10, 14);
    c.strokeStyle = 'rgba(240,178,78,0.28)';
    c.lineWidth = 1.6;
    c.strokeRect(wallX, top, wallW, bot - top);

    c.beginPath();
    c.moveTo(gx - 2, gy + 26);
    c.lineTo(gx - 2, gy - 16);
    c.quadraticCurveTo(gx - 2, gy - 40, gx + 18, gy - 40);
    c.quadraticCurveTo(gx + 38, gy - 40, gx + 38, gy - 16);
    c.lineTo(gx + 38, gy + 26);
    c.closePath();
    c.fillStyle = '#1b120d';
    c.fill();
    const arch = c.createRadialGradient(gx + 18, gy - 2, 2, gx + 18, gy - 2, 34);
    arch.addColorStop(0, 'rgba(255,196,120,0.55)');
    arch.addColorStop(1, 'rgba(255,150,70,0)');
    c.fillStyle = arch;
    c.beginPath();
    c.arc(gx + 18, gy - 2, 34, 0, Math.PI * 2);
    c.fill();

    c.textAlign = 'center';
    c.font = '600 13px ' + SERIF;
    c.fillStyle = '#FFD08A';
    c.fillText('窑门', gx + 4, top - 20);
  }

  function drawSlotLayer(c, snap, now) {
    let selId = -1;
    if (selectedUid !== null) {
      const sv = unitViewOf(snap, selectedUid);
      if (sv) selId = sv.id;
    }
    for (let i = 0; i < SLOTS.length; i += 1) {
      const pos = M.slotPos(i);
      const v = snap.board[i];
      const locked = i >= snap.maxBoard;
      const isSel = v && v.uid === selectedUid;
      const isMerge = !!(v && selId >= 0 && v.id === selId && v.uid !== selectedUid && v.star < 4);
      const isHover = hoverSlot === i;

      const glow = c.createRadialGradient(pos.x, pos.y + 16, 2, pos.x, pos.y + 16, 44);
      const a = locked ? 0.06 : (isSel ? 0.55 : isMerge ? 0.42 : isHover ? 0.3 : 0.2);
      glow.addColorStop(0, isMerge ? 'rgba(88,184,150,' + a + ')' : 'rgba(240,168,86,' + a + ')');
      glow.addColorStop(1, 'rgba(240,168,86,0)');
      c.fillStyle = glow;
      c.fillRect(pos.x - 56, pos.y - 40, 112, 112);

      c.fillStyle = locked ? 'rgba(52,46,40,0.9)' : 'rgba(58,42,32,0.95)';
      rrect(c, pos.x - 24, pos.y + 8, 48, 14, 6);
      c.fill();
      c.strokeStyle = locked ? 'rgba(150,140,128,0.3)' : 'rgba(232,162,75,0.28)';
      c.lineWidth = 1;
      c.stroke();

      if (v) {
        drawUnitTile(c, pos.x, pos.y, v, now);
        if (isMerge) {
          c.strokeStyle = 'rgba(120,232,192,' + (0.55 + 0.35 * Math.sin(now / 220)) + ')';
          c.lineWidth = 2.4;
          c.beginPath();
          c.ellipse(pos.x, pos.y + 14, 30, 13, 0, 0, Math.PI * 2);
          c.stroke();
        }
        if (isSel) {
          c.strokeStyle = 'rgba(255,214,140,' + (0.55 + 0.4 * Math.sin(now / 200)) + ')';
          c.lineWidth = 2.6;
          c.beginPath();
          c.ellipse(pos.x, pos.y + 15, 33, 15, 0, 0, Math.PI * 2);
          c.stroke();
        }
      } else if (locked) {
        c.strokeStyle = 'rgba(160,150,138,0.35)';
        c.lineWidth = 1.6;
        rrect(c, pos.x - 18, pos.y - 12, 36, 28, 6);
        c.stroke();
        c.fillStyle = 'rgba(180,170,158,0.4)';
        c.font = '11px sans-serif';
        c.textAlign = 'center';
        c.fillText('未解锁', pos.x, pos.y + 5);
        c.fillStyle = 'rgba(190,178,162,0.5)';
        c.beginPath();
        c.arc(pos.x, pos.y + 8, 4.5, 0, Math.PI * 2);
        c.fill();
      } else {
        c.setLineDash([5, 5]);
        c.strokeStyle = isHover ? 'rgba(255,214,140,0.7)' : 'rgba(200,164,116,0.44)';
        c.lineWidth = 1.6;
        c.beginPath();
        c.ellipse(pos.x, pos.y + 12, 26, 12, 0, 0, Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
        c.fillStyle = isHover ? 'rgba(255,224,170,0.85)' : 'rgba(190,164,130,0.5)';
        c.font = '11px sans-serif';
        c.textAlign = 'center';
        c.fillText('塔位 ' + (i + 1), pos.x, pos.y + 18);
      }
    }
  }

  function drawUnitTile(c, x, y, v, now) {
    const w = 40, h = 52;
    const bx = x - w / 2;
    const by = y - h * 0.72;

    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.beginPath();
    c.ellipse(x, by + h + 8, 22, 7, 0, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = v.cost >= 3 ? '#c2b189' : '#b9a98d';
    rrect(c, bx, by + 5, w, h, 7);
    c.fill();

    const bg = c.createLinearGradient(0, by, 0, by + h);
    bg.addColorStop(0, '#FFFDF6');
    bg.addColorStop(0.58, '#F8F2E5');
    bg.addColorStop(1, '#EADFC8');
    c.fillStyle = bg;
    rrect(c, bx, by, w, h, 7);
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = v.cost >= 3 ? 'rgba(214,160,72,0.7)' : v.cost === 2 ? 'rgba(72,150,190,0.6)' : 'rgba(140,114,80,0.45)';
    rrect(c, bx + 0.6, by + 0.6, w - 1.2, h - 1.2, 7);
    c.stroke();

    c.strokeStyle = 'rgba(255,255,255,0.65)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(bx + 5, by + 2.2);
    c.lineTo(bx + w - 5, by + 2.2);
    c.stroke();

    drawTileFace(c, v, x, by + h * 0.45, w);

    if (v.id >= 0) {
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.font = '7px ' + SERIF;
      c.fillStyle = '#C08A2E';
      c.fillText('★'.repeat(Math.min(4, v.star)), x, by + h - 3.2);
    }

    const manaW = w - 12;
    const manaY = by + h + 2.5;
    c.fillStyle = 'rgba(0,0,0,0.62)';
    rrect(c, bx + 6, manaY, manaW, 4, 2);
    c.fill();
    const ratio = Math.max(0, Math.min(1, (v.mana || 0) / 100));
    if (ratio > 0) {
      c.fillStyle = ratio >= 0.995 ? '#9FE8FF' : '#4FA8DC';
      rrect(c, bx + 6, manaY, Math.max(2, manaW * ratio), 4, 2);
      c.fill();
    }
    if (v.star >= 4) {
      c.strokeStyle = 'rgba(255,206,120,' + (0.5 + 0.4 * Math.sin(now / 260)) + ')';
      c.lineWidth = 2;
      rrect(c, bx - 2, by - 2, w + 4, h + 4, 9);
      c.stroke();
    }
  }

  function drawTileFace(c, v, cx, cy, w) {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (v.id === -1) {
      c.font = 'bold 23px ' + SERIF;
      c.fillStyle = '#B8231C';
      c.fillText('癞', cx, cy + 3);
      return;
    }
    const suit = v.suit;
    if (suit === 'wan') {
      c.font = '9px ' + SERIF;
      c.fillStyle = '#2A2622';
      c.fillText(v.faceText.slice(0, 1), cx, cy - 14);
      c.font = 'bold 24px ' + SERIF;
      c.fillStyle = '#B8231C';
      c.fillText('萬', cx, cy + 5);
      return;
    }
    if (suit === 'tong') {
      const n = Math.min(4, Math.max(1, v.rank));
      const positions = n === 1 ? [[0, 0]] : n === 2 ? [[0, -8], [0, 8]] : n === 3 ? [[-8, -9], [0, 0], [8, 9]] : [[-8, -8], [8, -8], [-8, 8], [8, 8]];
      const rr = n <= 2 ? 6.4 : 5.2;
      const colors = ['#C0392B', '#2E7D52', '#2C5F8A'];
      for (let i = 0; i < positions.length; i += 1) {
        const px = cx + positions[i][0], py = cy + positions[i][1];
        c.fillStyle = '#FBF6EA';
        c.beginPath(); c.arc(px, py, rr, 0, Math.PI * 2); c.fill();
        c.strokeStyle = colors[i % 3];
        c.lineWidth = 2;
        c.stroke();
        c.fillStyle = colors[i % 3];
        c.beginPath(); c.arc(px, py, rr * 0.42, 0, Math.PI * 2); c.fill();
      }
      return;
    }
    if (suit === 'tiao') {
      const n = Math.min(3, Math.max(1, v.rank));
      for (let i = 0; i < n; i += 1) {
        const x = cx + (i - (n - 1) / 2) * 9;
        c.fillStyle = '#2E8B62';
        rrect(c, x - 3.1, cy - 12, 6.2, 24, 3);
        c.fill();
        c.strokeStyle = '#1D5E40';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(x - 2.6, cy - 4); c.lineTo(x + 2.6, cy - 4);
        c.moveTo(x - 2.6, cy + 4); c.lineTo(x + 2.6, cy + 4);
        c.stroke();
      }
      return;
    }
    if (suit === 'feng') {
      c.fillStyle = '#2C5F8A';
      c.beginPath(); c.arc(cx, cy - 17, 1.8, 0, Math.PI * 2); c.fill();
      c.font = 'bold 25px ' + SERIF;
      c.fillStyle = '#23201C';
      c.fillText(v.faceText, cx, cy + 3);
      return;
    }
    if (v.id === 31) {
      c.font = 'bold 25px ' + SERIF;
      c.fillStyle = '#B8231C';
      c.fillText('中', cx, cy + 3);
      return;
    }
    if (v.id === 32) {
      c.font = 'bold 25px ' + SERIF;
      c.fillStyle = '#1F7A4D';
      c.fillText('发', cx, cy + 3);
      return;
    }
    c.strokeStyle = '#2C5F8A';
    c.lineWidth = 2;
    rrect(c, cx - 13, cy - 17, 26, 34, 3);
    c.stroke();
    c.lineWidth = 1.2;
    rrect(c, cx - 9.5, cy - 13.5, 19, 27, 2);
    c.stroke();
  }

  function enemyVisualOffset(e) {
    if (e.kind === 'boss') return { x: 0, y: 0 };
    const pA = C.pointAtProgress(Math.max(0, e.progress - 0.004), LW, LH);
    const pB = C.pointAtProgress(Math.min(1, e.progress + 0.004), LW, LH);
    const dx = pB.x - pA.x, dy = pB.y - pA.y;
    const len = Math.hypot(dx, dy) || 1;
    const off = ((e.uid % 5) - 2) * 5;
    return { x: -dy / len * off, y: dx / len * off };
  }

  function drawEnemies(c, snap, now) {
    for (let i = 0; i < snap.enemies.length; i += 1) {
      const e = snap.enemies[i];
      const off = enemyVisualOffset(e);
      const x = e.x + off.x, y = e.y + off.y;
      const ratio = e.maxHp > 0 ? Math.max(0, e.hp / e.maxHp) : 0;
      const barDy = (e.uid % 2) * 5;
      if (e.kind === 'boss') drawBoss(c, x, y, e, ratio, now, 0);
      else if (e.kind === 'elite') drawElite(c, x, y, e, ratio, now, barDy);
      else if (e.kind === 'split') drawSplit(c, x, y, e, ratio, barDy);
      else drawSmall(c, x, y, e, ratio, now, barDy);

      if (e.slowed) {
        c.strokeStyle = 'rgba(96,186,246,0.75)';
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(x, y + 10, 14, 5.5, 0, 0, Math.PI * 2);
        c.stroke();
      }
      if (e.armorBroken) {
        const bx = x + 10, by = y - 14;
        c.strokeStyle = '#FFCE7A';
        c.lineWidth = 1.6;
        c.beginPath();
        c.moveTo(bx, by - 5);
        c.lineTo(bx + 5, by - 2);
        c.lineTo(bx + 4, by + 4);
        c.lineTo(bx - 2, by + 5);
        c.closePath();
        c.stroke();
        c.beginPath();
        c.moveTo(bx + 2, by - 3);
        c.lineTo(bx + 3, by + 2);
        c.stroke();
      }
    }
  }

  function enemyShadow(c, x, y, rx) {
    c.fillStyle = 'rgba(0,0,0,0.34)';
    c.beginPath();
    c.ellipse(x, y + rx * 0.86, rx * 0.82, rx * 0.3, 0, 0, Math.PI * 2);
    c.fill();
  }

  function hpBar(c, x, y, w, h, ratio, boss) {
    c.fillStyle = 'rgba(0,0,0,0.62)';
    rrect(c, x - w / 2, y, w, h, h / 2);
    c.fill();
    const g = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    g.addColorStop(0, boss ? '#E4382A' : '#D4634A');
    g.addColorStop(1, boss ? '#FF9B4A' : '#F2B463');
    c.fillStyle = g;
    rrect(c, x - w / 2, y, Math.max(1.5, w * ratio), h, h / 2);
    c.fill();
    c.strokeStyle = boss ? 'rgba(255,190,120,0.8)' : 'rgba(0,0,0,0.4)';
    c.lineWidth = boss ? 1.4 : 1;
    rrect(c, x - w / 2, y, w, h, h / 2);
    c.stroke();
  }

  function drawSmall(c, x, y, e, ratio, now, barDy) {
    const rr = 18.5;
    enemyShadow(c, x, y, rr);
    const g = c.createRadialGradient(x - rr * 0.3, y - rr * 0.4, rr * 0.2, x, y, rr * 1.15);
    g.addColorStop(0, '#C69A79');
    g.addColorStop(0.55, '#946B52');
    g.addColorStop(1, '#5A4030');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, rr, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(38,24,16,0.55)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(x, y, rr, 0, Math.PI * 2);
    c.stroke();

    c.strokeStyle = 'rgba(238,206,164,0.35)';
    c.lineWidth = 1.4;
    for (let k = -1; k <= 1; k += 1) {
      c.beginPath();
      c.arc(x, y + k * rr * 0.34, rr * 0.82, Math.PI * 1.1, Math.PI * 1.9);
      c.stroke();
    }
    c.fillStyle = '#FFD27A';
    c.beginPath(); c.arc(x - rr * 0.3, y - rr * 0.22, rr * 0.16, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(x + rr * 0.3, y - rr * 0.22, rr * 0.16, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#2A1B12';
    c.beginPath(); c.arc(x - rr * 0.3, y - rr * 0.22, rr * 0.07, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(x + rr * 0.3, y - rr * 0.22, rr * 0.07, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(60,44,32,0.8)';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(x - rr * 0.5, y + rr * 0.7); c.lineTo(x - rr * 0.62, y + rr * 1.05);
    c.moveTo(x + rr * 0.5, y + rr * 0.7); c.lineTo(x + rr * 0.62, y + rr * 1.05);
    c.stroke();
    hpBar(c, x, y - rr - 10 - (barDy || 0), 30, 4, ratio, false);
  }

  function drawElite(c, x, y, e, ratio, now, barDy) {
    const rr = 24;
    enemyShadow(c, x, y, rr);
    c.save();
    c.shadowColor = 'rgba(190,80,120,0.65)';
    c.shadowBlur = 12;
    const g = c.createRadialGradient(x - rr * 0.3, y - rr * 0.5, rr * 0.2, x, y, rr * 1.2);
    g.addColorStop(0, '#D3B7A4');
    g.addColorStop(0.55, '#9A6E63');
    g.addColorStop(1, '#5B3C42');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, rr, 0, Math.PI * 2);
    c.fill();
    c.restore();

    c.strokeStyle = 'rgba(220,120,158,0.8)';
    c.lineWidth = 2.2;
    c.beginPath();
    c.arc(x, y, rr + 2, 0, Math.PI * 2);
    c.stroke();

    c.strokeStyle = 'rgba(240,206,160,0.4)';
    c.lineWidth = 1.6;
    for (let k = -1; k <= 1; k += 1) {
      c.beginPath();
      c.arc(x, y + k * rr * 0.36, rr * 0.8, Math.PI * 1.06, Math.PI * 1.94);
      c.stroke();
    }
    c.fillStyle = '#FF8E6E';
    c.beginPath(); c.arc(x - rr * 0.32, y - rr * 0.24, rr * 0.15, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(x + rr * 0.32, y - rr * 0.24, rr * 0.15, 0, Math.PI * 2); c.fill();

    const sx = x - rr - 4, sy = y - 2;
    c.fillStyle = '#3A2A24';
    c.strokeStyle = '#FFC46A';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(sx, sy - 9);
    c.lineTo(sx + 9, sy - 4);
    c.lineTo(sx + 9, sy + 4);
    c.quadraticCurveTo(sx + 4, sy + 10, sx, sy + 12);
    c.quadraticCurveTo(sx - 5, sy + 10, sx - 9, sy + 4);
    c.lineTo(sx - 9, sy - 4);
    c.closePath();
    c.fill();
    c.stroke();
    if (e.armor > 0) {
      c.fillStyle = '#FFD79A';
      c.font = 'bold 10px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(e.effectiveArmor >>> 0), sx, sy + 1);
    }

    hpBar(c, x, y - rr - 12 - (barDy || 0), 42, 4.6, ratio, false);
  }

  function drawBoss(c, x, y, e, ratio, now, barDy) {
    const rr = 36;
    c.save();
    c.shadowColor = 'rgba(255,108,52,0.75)';
    c.shadowBlur = 26;
    enemyShadow(c, x, y, rr);

    c.beginPath();
    for (let i = 0; i < 11; i += 1) {
      const a = (i / 11) * Math.PI * 2 - Math.PI / 2;
      const rad = rr + rr * 0.26 * Math.abs(Math.sin(i * 2.3 + now / 620));
      const px = x + Math.cos(a) * rad;
      const py = y + Math.sin(a) * rad * 0.94;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
    const g = c.createRadialGradient(x - rr * 0.2, y - rr * 0.35, rr * 0.2, x, y, rr * 1.1);
    g.addColorStop(0, '#FF9A54');
    g.addColorStop(0.4, '#9C3B28');
    g.addColorStop(0.78, '#4A211B');
    g.addColorStop(1, '#2A1512');
    c.fillStyle = g;
    c.fill();
    c.lineWidth = 2.4;
    c.strokeStyle = 'rgba(255,176,96,0.85)';
    c.stroke();
    c.restore();

    c.strokeStyle = 'rgba(255,208,120,0.9)';
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(x - rr * 0.5, y - rr * 0.3);
    c.lineTo(x - rr * 0.2, y + rr * 0.1);
    c.lineTo(x + rr * 0.1, y - rr * 0.22);
    c.lineTo(x + rr * 0.44, y + rr * 0.3);
    c.stroke();

    c.fillStyle = '#FFE27A';
    c.beginPath(); c.arc(x - rr * 0.3, y - rr * 0.26, 3.4, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(x + rr * 0.3, y - rr * 0.26, 3.4, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#2A1512';
    c.beginPath(); c.arc(x - rr * 0.3, y - rr * 0.26, 1.4, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(x + rr * 0.3, y - rr * 0.26, 1.4, 0, Math.PI * 2); c.fill();

    const bx = x, by = y - rr - 26;
    c.fillStyle = 'rgba(120,32,22,0.92)';
    rrect(c, bx - 22, by - 11, 44, 16, 4);
    c.fill();
    c.strokeStyle = 'rgba(255,190,110,0.8)';
    c.lineWidth = 1.2;
    c.stroke();
    c.fillStyle = '#FFD08A';
    c.font = 'bold 10px ' + SERIF;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('Boss', bx, by - 3);

    hpBar(c, x, y - rr - 13 - (barDy || 0), 70, 6.6, ratio, true);
  }

  function drawSplit(c, x, y, e, ratio, barDy) {
    const rr = 10.5;
    enemyShadow(c, x, y, rr);
    c.fillStyle = '#4A3A30';
    c.beginPath();
    c.arc(x, y, rr, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(255,190,110,0.35)';
    c.lineWidth = 1;
    c.beginPath();
    c.arc(x, y, rr, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = '#2E211A';
    c.lineWidth = 1.4;
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      c.beginPath();
      c.moveTo(x + Math.cos(a) * rr * 0.7, y + Math.sin(a) * rr * 0.7);
      c.lineTo(x + Math.cos(a) * rr * 1.45, y + Math.sin(a) * rr * 1.45);
      c.stroke();
    }
    c.fillStyle = '#FF8A5A';
    c.beginPath(); c.arc(x, y, 2, 0, Math.PI * 2); c.fill();
    hpBar(c, x, y - rr - 8 - (barDy || 0), 18, 3, ratio, false);
  }

  function drawFx(c) {
    let i;
    for (i = 0; i < FX.rings.length; i += 1) {
      const r = FX.rings[i];
      const k = r.t / r.dur;
      const rad = r.r0 + (r.r1 - r.r0) * k;
      c.globalAlpha = Math.max(0, 1 - k) * 0.92;
      c.strokeStyle = r.color;
      c.lineWidth = r.w;
      c.beginPath();
      c.arc(r.x, r.y, rad, 0, Math.PI * 2);
      c.stroke();
      c.globalAlpha = 1;
    }
    for (i = 0; i < FX.shots.length; i += 1) {
      const s = FX.shots[i];
      const k = s.t / s.dur;
      c.globalAlpha = Math.max(0, 1 - k);
      if (s.kind === 'orb') {
        const px = s.x1 + (s.x2 - s.x1) * k;
        const py = s.y1 + (s.y2 - s.y1) * k - Math.sin(Math.PI * k) * s.arc;
        c.fillStyle = s.color;
        c.shadowColor = s.color;
        c.shadowBlur = 12;
        c.beginPath();
        c.arc(px, py, s.w, 0, Math.PI * 2);
        c.fill();
        c.shadowBlur = 0;
      } else if (s.kind === 'arc') {
        c.strokeStyle = s.color;
        c.lineWidth = s.w;
        c.beginPath();
        c.moveTo(s.x1, s.y1);
        const mx = (s.x1 + s.x2) / 2 + 16;
        const my = (s.y1 + s.y2) / 2 - 18;
        c.quadraticCurveTo(mx, my, s.x2, s.y2);
        c.stroke();
      } else if (s.kind === 'coin') {
        const px = s.x1 + (s.x2 - s.x1) * k;
        const py = s.y1 + (s.y2 - s.y1) * k - Math.sin(Math.PI * k) * s.arc;
        c.fillStyle = s.color;
        c.beginPath();
        c.arc(px, py, s.w, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#8b5e14';
        c.beginPath();
        c.arc(px, py, s.w * 0.36, 0, Math.PI * 2);
        c.fill();
      } else {
        c.strokeStyle = s.color;
        c.lineWidth = s.w;
        c.shadowColor = s.color;
        c.shadowBlur = 10;
        c.beginPath();
        c.moveTo(s.x1, s.y1);
        c.lineTo(s.x2, s.y2);
        c.stroke();
        c.shadowBlur = 0;
      }
      c.globalAlpha = 1;
    }
    for (i = 0; i < FX.parts.length; i += 1) {
      const p = FX.parts[i];
      const k = p.t / p.dur;
      const px = p.x + p.vx * p.t;
      const py = p.y + p.vy * p.t + 60 * p.t * p.t;
      c.globalAlpha = Math.max(0, 1 - k);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(px, py, p.size, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;
    }
    for (i = 0; i < FX.nums.length; i += 1) {
      const n = FX.nums[i];
      const k = n.t / n.dur;
      c.globalAlpha = Math.max(0, 1 - k);
      c.textAlign = 'center';
      c.font = 'bold ' + n.size + 'px -apple-system, "PingFang SC", sans-serif';
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillText(n.text, n.x + 1, n.y - 26 * k + 1);
      c.fillStyle = n.color;
      c.fillText(n.text, n.x, n.y - 26 * k);
      c.globalAlpha = 1;
    }
  }

  function drawFrame(c) {
    c.strokeStyle = 'rgba(240,178,78,0.22)';
    c.lineWidth = 1.6;
    const m = 8, len = 26;
    const corners = [[m, m, 1, 1], [LW - m, m, -1, 1], [m, LH - m, 1, -1], [LW - m, LH - m, -1, -1]];
    for (let i = 0; i < corners.length; i += 1) {
      const p = corners[i];
      c.beginPath();
      c.moveTo(p[0] + p[2] * len, p[1]);
      c.lineTo(p[0], p[1]);
      c.lineTo(p[0], p[1] + p[3] * len);
      c.stroke();
    }
  }

  function drawBoard(snap, now) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, LW, LH);
    ctx.save();
    if (now < shakeUntil) {
      const amp = 3.4 * ((shakeUntil - now) / 320);
      ctx.translate((Math.random() - 0.5) * amp * 2, (Math.random() - 0.5) * amp * 2);
    }
    const hasBoss = snap.enemies.some(function (e) { return e.kind === 'boss'; });
    const hasElite = snap.enemies.some(function (e) { return e.kind === 'elite'; });
    const pulse = 0.5 + 0.5 * Math.sin(now / 420);
    drawFloor(ctx, now, hasBoss ? 1 : hasElite ? 0.6 : 0.15, pulse);
    drawPath(ctx, now, hasBoss ? pulse : hasElite ? pulse * 0.6 : 0.12);
    drawGate(ctx, now);
    drawMouth(ctx, now);
    drawSlotLayer(ctx, snap, now);
    drawEnemies(ctx, snap, now);
    drawFx(ctx);
    drawFrame(ctx);
    if (paused) {
      ctx.fillStyle = 'rgba(10,8,6,0.5)';
      ctx.fillRect(0, 0, LW, LH);
      ctx.textAlign = 'center';
      ctx.font = 'bold 30px ' + SERIF;
      ctx.fillStyle = 'rgba(255,220,168,0.92)';
      ctx.fillText('已暂停', LW / 2, LH / 2 - 4);
      ctx.font = '13px sans-serif';
      ctx.fillStyle = 'rgba(230,200,160,0.75)';
      ctx.fillText('点右上「继续」回到战场', LW / 2, LH / 2 + 26);
    }
    ctx.restore();
  }

  /* ================= 快照辅助 ================= */

  function findAll(snap, uid) {
    for (let i = 0; i < snap.board.length; i += 1) if (snap.board[i] && snap.board[i].uid === uid) return snap.board[i];
    for (let i = 0; i < snap.bench.length; i += 1) if (snap.bench[i] && snap.bench[i].uid === uid) return snap.bench[i];
    return null;
  }

  function unitViewOf(snap, uid) { return uid === null || uid === undefined ? null : findAll(snap, uid); }

  function unitIndexOnBoard(snap, uid) {
    for (let i = 0; i < snap.board.length; i += 1) if (snap.board[i] && snap.board[i].uid === uid) return i;
    return -1;
  }

  function unitPosOf(snap, uid) {
    const idx = unitIndexOnBoard(snap, uid);
    if (idx < 0) return null;
    return M.slotPos(idx);
  }

  function enemyPosOf(snap, uid) {
    for (let i = 0; i < snap.enemies.length; i += 1) if (snap.enemies[i].uid === uid) return snap.enemies[i];
    const p = lastEnemyPos.get(uid);
    return p || null;
  }

  function shotStyleFor(v) {
    if (!v) return { color: '#FFC46A', w: 2.4, dur: 0.14 };
    if (v.id === 31) return { color: '#FF6A4E', w: 4, dur: 0.19 };
    if (v.id === 32) return { color: '#FFD75A', w: 3.4, dur: 0.18, kind: 'coin' };
    if (v.id === 33) return { color: '#9FE3D2', w: 3, dur: 0.18, kind: 'orb', arc: 14 };
    if (v.suit === 'wan') return { color: '#FFC46A', w: 3.6, dur: 0.17 };
    if (v.suit === 'tong') return { color: '#F08A3C', w: 4.4, dur: 0.22, kind: 'orb', arc: 26 };
    if (v.suit === 'tiao') return { color: '#6FD3C4', w: 1.9, dur: 0.12 };
    if (v.suit === 'feng') return { color: '#58B896', w: 2.6, dur: 0.2, kind: 'arc' };
    return { color: '#FFC46A', w: 2.6, dur: 0.16 };
  }

  function skillDesc(v) {
    if (!v) return '';
    if (v.id === -1) return '把癞子拖到同名棋子上可以升一星，拖到另一张癞子上只是换位置。';
    if (v.id === 31) return '技能：对血量最高的敌人打出 6.5 倍重击，对 Boss 再额外提高 30%。';
    if (v.id === 32) return '技能：立刻进账金币并短时间提速，普攻每 5 次再掉 1 金。';
    if (v.id === 33) return '技能：回补基地生命并给全队补蓝，是拖时间的护墙好手。';
    switch (v.suit) {
      case 'wan': return '技能：对目标与身旁最多 4 名敌人打出 2.6 倍穿透重炮，护甲越高越显威力。';
      case 'tong': return '技能：向目标落点轰炸，范围内敌人受到 2.3 倍满贯伤害。';
      case 'tiao': return '技能：对目标连续射击 5 次并附加减速，堆攻速的连庄好手。';
      case 'feng': return '技能：全场敌人受 1.4 倍伤害并被减速、削甲，是铁壁词条的解法。';
      default: return '';
    }
  }

  /* ================= DOM 渲染（签名缓存） ================= */

  function setSig(key, sig, fn) {
    if (sigs[key] === sig) return false;
    sigs[key] = sig;
    fn();
    return true;
  }

  function renderTop(snap) {
    const total = (game.p && game.p.totalStages) || 24;
    const endless = !!snap.endlessStarted;
    $('stageLabel').textContent = endless
      ? ('无尽挑战 · 第 ' + snap.stage + ' 关')
      : (snap.stageLabel + '（' + snap.stage + '/' + total + '）');
    $('stageProgressFill').style.width = (endless ? 100 : Math.min(100, (snap.stage / total) * 100)).toFixed(1) + '%';

    const box = $('bossModBox');
    if (snap.bossMod) {
      box.classList.add('on');
      $('bossModName').textContent = 'Boss 词条 · ' + snap.bossMod.name;
      $('bossModDesc').textContent = snap.bossMod.desc;
      $('bossModTip').textContent = snap.bossModTip || '';
    } else {
      box.classList.remove('on');
      $('bossModName').textContent = '本波无特殊词条';
      $('bossModDesc').textContent = '';
      $('bossModTip').textContent = '';
    }

    $('goldValue').textContent = String(Math.round(snap.gold));
    const intEl = $('interestPreview');
    intEl.textContent = '下波利息 +' + snap.interest + (snap.interest >= snap.interestCap ? '（已吃满）' : '');
    intEl.classList.toggle('maxed', snap.interest >= snap.interestCap);

    const ratio = snap.maxLife > 0 ? snap.life / snap.maxLife : 0;
    $('lifeBarFill').style.width = (Math.max(0, Math.min(1, ratio)) * 100).toFixed(1) + '%';
    $('lifeValue').textContent = Math.max(0, Math.round(snap.life)) + '/' + Math.round(snap.maxLife);
    const low = ratio < 0.3;
    $('lifeBarFill').classList.toggle('low', low);
    $('lifeStat') && $('lifeStat').classList.toggle('low', low);
    $('lifeBarFill').classList.toggle('hit', performance.now() < lifeFlashEnd);

    $('boardCountLabel').textContent = '上阵 ' + snap.boardCount + '/' + snap.maxBoard;

    let streak = '尚无连胜';
    if (snap.winStreak > 0) {
      streak = '连胜 ' + snap.winStreak + ' 场 · 下波额外 +' + M.streakBonusFor(snap.winStreak + 1) + ' 金';
    } else if (snap.loseStreak > 0) {
      streak = '连败 ' + snap.loseStreak + ' 场 · 下波额外 +' + M.streakBonusFor(snap.loseStreak + 1) + ' 金';
    }
    $('streakLabel').textContent = streak;

    const vsOn = snap.vsEnabled !== false;
    if ($('vsLevelStat')) $('vsLevelStat').classList.toggle('hidden', !vsOn);
    if (vsOn) {
      $('vsLevelValue').textContent = 'Lv ' + snap.level;
      const ratio = snap.xpNeeded > 0 ? snap.xp / snap.xpNeeded : 0;
      $('xpBarFill').style.width = (Math.max(0, Math.min(1, ratio)) * 100).toFixed(1) + '%';
      $('xpText').textContent = Math.floor(snap.xp) + ' / ' + snap.xpNeeded + ' 经验';
      const ab = $('btnAutoLevel');
      if (ab) {
        ab.textContent = '自动强化：' + (snap.autoLevelUp ? '开' : '关');
        ab.classList.toggle('on', !!snap.autoLevelUp);
        ab.classList.toggle('off', !snap.autoLevelUp);
      }
      const pickBtn = $('btnLevelPick');
      if (pickBtn) {
        const hasPending = !snap.autoLevelUp && snap.pendingLevelUps > 0;
        pickBtn.classList.toggle('hidden', !hasPending);
        if (hasPending) pickBtn.textContent = '强化可选 ×' + snap.pendingLevelUps;
      }
    } else if ($('btnAutoLevel')) {
      $('btnAutoLevel').classList.add('hidden');
      $('btnLevelPick').classList.add('hidden');
    }
  }

  const FAN_ACTIVE_TEXT = {
    shunzi: '数字牌攻速与全队伤害提升中',
    pengpeng: '全队伤害与暴击率加成生效中',
    qingyise: '全队独立伤害倍率放大生效中',
    hunyise: '全队混一色倍率加成生效中',
    dayuansan: '能量回复加快、胜利额外产金',
    sifeng: '全场常驻减速并提高暴击率',
    yaojiu: '对高生命敌人增伤效果生效中',
  };

  function renderEvolutions(snap) {
    const list = snap.evolutionList || [];
    const sig = list.map(function (e) { return e.id + (e.unlocked ? '1' : '0') + e.progressText; }).join('|');
    setSig('evoList', sig, function () {
      const count = list.filter(function (e) { return e.unlocked; }).length;
      $('evoCountText').textContent = count + '/' + list.length + ' 已进化';
      if ($('evoDetails') && count > 0 && !sigs.evoAutoOpen) {
        sigs.evoAutoOpen = true;
        $('evoDetails').open = true;
      }
      $('evoList').innerHTML = list.map(function (e) {
        return '<div class="evo-card' + (e.unlocked ? ' unlocked' : '') + '" data-evo-id="' + e.id + '">' +
          '<div class="evoTop"><span class="evoName">' + e.name + '</span>' +
          '<span class="evoBadge">' + (e.unlocked ? '已进化' : '待达成') + '</span></div>' +
          (e.unlocked ? '<div class="evoProg">' + e.effectText + '</div>' : '<div class="evoProg">' + e.progressText + '</div><div class="evoReq">' + e.reqText + '</div>') +
          '</div>';
      }).join('');
    });
  }

  function renderFans(snap) {
    const hints = snap.fanHints || [];
    const sig = [snap.fans.totalFan, hints.map(function (h) {
      return h.id + (h.active ? '1' : '0') + h.fan + h.missingText;
    }).join('~'), Object.keys(expandedFans).join(',')].join('|');
    setSig('fans', sig, function () {
      $('totalFanValue').textContent = '总番 ' + snap.fans.totalFan + ' 番';
      $('fanList').innerHTML = hints.map(function (h) {
        const open = !!expandedFans[h.id];
        return '<div class="fan-card' + (h.active ? ' active' : '') + '" data-fan-id="' + h.id + '">' +
          '<div class="fanTop"><span class="fanName">' + h.name + '</span>' +
          '<span class="fanFanBadge">' + (h.fan > 0 ? '+' + h.fan + '番' : '待凑') + '</span>' +
          (h.active ? '<span class="fanFlag">已激活</span>' : '') +
          '</div>' +
          '<div class="fanState">' + (h.active ? (FAN_ACTIVE_TEXT[h.id] || '番型加成生效中') : h.missingText) + '</div>' +
          (open ? '<div class="fanDetail">' + h.desc + '</div>' : '') +
          '</div>';
      }).join('');
    });
  }

  function renderBonus(snap) {
    const b = snap.fans.bonuses;
    const sig = [b.additive, b.independentMul, b.critChance, b.huEnergyMul, b.keziBonus, b.permanentSlow,
      snap.fans.activeIds.join(','), b.globalDmgMul].join('|');
    setSig('bonus', sig, function () {
      const rows = [];
      rows.push(['全队伤害加成', '+' + Math.round(b.additive * 100) + '%', b.additive > 0.001]);
      rows.push(['独立伤害倍率', '×' + b.independentMul.toFixed(2), b.independentMul > 1.001]);
      rows.push(['暴击率', Math.round(b.critChance * 100) + '%', b.critChance > 0.051]);
      rows.push(['胡牌能量获取', '×' + b.huEnergyMul.toFixed(2), b.huEnergyMul > 1.001]);
      if (snap.fans.activeIds.indexOf('shunzi') >= 0) rows.push(['顺子攻速加成', '+' + Math.round(b.shunziRateBonus * 100) + '%', true]);
      if (b.keziBonus > 0) rows.push(['3/4 星刻子加伤', '+' + Math.round(b.keziBonus * 100) + '%', true]);
      if (b.permanentSlow > 0) rows.push(['全场常驻减速', Math.round(b.permanentSlow * 100) + '%', true]);
      $('bonusBox').innerHTML = rows.map(function (r) {
        return '<div class="bonusRow' + (r[2] ? '' : ' off') + '"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
      }).join('') + '<div class="bonusTotal"><span>全队总输出</span><b>×' + b.globalDmgMul.toFixed(2) + '</b></div>';
    });
  }

  function renderBench(snap) {
    const counts = {};
    [].concat(snap.board, snap.bench).forEach(function (v) {
      if (v && v.id >= 0) counts[v.id] = (counts[v.id] || 0) + 1;
    });
    const selView = selectedUid === null ? null : findAll(snap, selectedUid);
    const selId = selView ? selView.id : -1;
    const sig = [snap.bench.map(function (v) { return v ? (v.uid + ':' + v.id + ':' + v.star) : '-'; }).join(','),
      selectedUid === null ? '-' : selectedUid, selId, snap.phase].join('|');
    setSig('bench', sig, function () {
      let html = '';
      for (let i = 0; i < snap.bench.length; i += 1) {
        const v = snap.bench[i];
        if (v) {
          const canMerge = v.id >= 0 && selId >= 0 && v.id === selId && v.uid !== selectedUid && v.star < 4;
          const dot = v.id >= 0 && (counts[v.id] || 0) >= 2 && v.star < 4;
          html += '<div class="bench-slot filled" data-bench-index="' + i + '">' +
            tileHTML(v, {
              uid: v.uid, benchIndex: i, selected: v.uid === selectedUid,
              mergeHint: canMerge, mergeDot: dot || (canMerge && !dot),
              title: v.name + ' · ' + v.star + ' 星 · ' + v.role
            }) + '</div>';
        } else {
          html += '<div class="bench-slot empty" data-bench-index="' + i + '">' +
            '<span class="slotNo">' + (i + 1) + '</span></div>';
        }
      }
      $('benchSlots').innerHTML = html;
    });
  }

  function renderSelected(snap) {
    const selView = selectedUid === null ? null : findAll(snap, selectedUid);
    if (!selView && selectedUid !== null) selectedUid = null;
    const sig = selView
      ? [selView.uid, selView.id, selView.star, Math.round(selView.mana / 8), snap.phase].join('|')
      : ('none|' + snap.phase);
    setSig('selected', sig, function () {
      const el = $('selectedInfo');
      if (!selView) {
        el.className = 'selectedInfo';
        el.innerHTML = '<div class="selEmpty">点选一张牌查看属性：换位、卖牌、凑番型都在这里。</div>';
        return;
      }
      el.className = 'selectedInfo hasSel';
      const stars = '★'.repeat(Math.min(4, selView.star));
      const sellBtn = selView.id >= 0
        ? '<button type="button" class="btn tiny" id="btnSellSelected"' + (snap.phase === 'battle' ? ' disabled' : '') +
          '>卖牌 +' + selView.sellPrice + '金</button>'
        : '';
      el.innerHTML =
        '<div class="selMain"><span class="selName">' + selView.name + '</span>' +
        '<span class="selStar">' + stars + ' ' + selView.star + ' 星</span>' +
        '<span class="selMeta">' + selView.role + ' · 技能「' + selView.skillName + '」</span></div>' +
        '<span class="selMeta">攻击 ' + Math.round(selView.effDmg) + ' · 攻速 ' + selView.effRate.toFixed(2) + ' 次/秒 · 蓝量 ' + Math.round(selView.mana) + '/100</span>' +
        '<span class="selSkill">' + skillDesc(selView) + '</span>' +
        '<div class="selBtns">' + sellBtn +
        '<button type="button" class="btn tiny" id="btnDeselect">取消选中</button></div>';
    });
  }

  function renderShop(snap) {
    const sig = [snap.shop.map(function (it) { return it ? (it.id + ':' + it.cost + ':' + it.poolLeft) : '-'; }).join(','),
      Math.floor(snap.gold), snap.refreshCost, snap.phase, snap.shopLocked ? 1 : 0].join('|');
    setSig('shop', sig, function () {
      $('shopSlots').innerHTML = snap.shop.map(function (it, i) {
        if (!it) return '<div class="shop-card sold" data-shop-index="' + i + '"><span>已购</span></div>';
        const afford = snap.gold >= it.cost;
        const view = { id: it.id, name: it.name, faceText: it.faceText, suit: it.suit, rank: it.rank, star: 1, tiles: 1, cost: it.cost };
        return '<div class="shop-card' + (afford ? '' : ' cant-afford') + '" data-shop-index="' + i + '">' +
          '<div class="shopTile">' + tileHTML(view, { size: 'mid', title: it.name + ' · ' + it.role }) + '</div>' +
          '<div class="shopMeta"><div class="shopName">' + it.name + '</div>' +
          '<div class="shopRole">' + it.role + '</div>' +
          '<div class="shopBottom"><span class="shopPool">池剩 ' + it.poolLeft + '</span>' +
          '<span class="btn-buy-shop">' + it.cost + ' 金</span></div></div></div>';
      }).join('');
    });

    const refreshBtn = $('btnRefreshShop');
    if (snap.refreshTokens > 0) {
      refreshBtn.textContent = '免费刷新（券×' + snap.refreshTokens + '）';
      refreshBtn.classList.remove('cant-afford');
    } else {
      refreshBtn.textContent = '刷新商店（' + snap.refreshCost + ' 金）';
      refreshBtn.classList.toggle('cant-afford', snap.gold < snap.refreshCost);
    }
    const lockBtn = $('btnShopLock');
    lockBtn.textContent = '锁定商店：' + (snap.shopLocked ? '开' : '关');
    lockBtn.classList.toggle('active', !!snap.shopLocked);
  }

  function renderRight(snap) {
    const pct = snap.huGaugeMax > 0 ? Math.min(100, (snap.huGauge / snap.huGaugeMax) * 100) : 0;
    $('huGaugeFill').style.width = pct.toFixed(1) + '%';
    $('huGaugeText').textContent = Math.floor(snap.huGauge) + ' / ' + snap.huGaugeMax;

    const preview = snap.huPreview;
    const psig = [preview.fan, preview.fanNames.join(','), preview.dmgPerEnemy, preview.estTotalDamage, snap.enemies.length, snap.phase].join('|');
    setSig('huPreview', psig, function () {
      const tags = preview.fanNames.length
        ? preview.fanNames.map(function (n) { return '<span class="tag">' + n + '</span>'; }).join('')
        : '<span class="tag muted">还没有激活番种</span>';
      $('huPreviewBox').innerHTML =
        '<div class="huFanRow"><span class="huFanValue">' + preview.fan + ' 番</span><span class="huFanHint">当前可胡</span></div>' +
        '<div class="huTags">' + tags + '</div>' +
        '<div class="huDmg">预计单敌伤害 <b>' + preview.dmgPerEnemy + '</b>' +
        (snap.enemies.length ? (' · 场上 ' + snap.enemies.length + ' 只，全清预计 <b>' + preview.estTotalDamage + '</b>') : ' · 场上暂无敌人') +
        '</div>';
    });

    const ready = !!snap.canHu;
    const huBtn = $('btnHu');
    huBtn.disabled = !ready;
    huBtn.textContent = ready ? '胡牌！（空格）' : (snap.phase === 'battle' ? '攒能量中…' : (snap.phase === 'gameover' ? '本局已结束' : '开战后可胡牌'));
    huBtn.classList.toggle('ready', ready);

    const rsig = snap.relics.map(function (r) { return r.id; }).join(',');
    setSig('relics', rsig, function () {
      if (!snap.relics.length) {
        $('relicList').innerHTML = '<span class="relicEmpty">击败每大关 Boss 后三选一获得遗物，开局先选一件。</span>';
      } else {
        $('relicList').innerHTML = snap.relics.map(function (r) {
          return '<span class="relicBadge" title="' + r.desc.replace(/"/g, '') + '">' + r.name + '</span>';
        }).join('');
      }
    });

    const st = snap.stats;
    const sSig = [st.huCount, st.maxFan, st.maxHuTotalDamage, st.kills, st.leaks, st.maxFanNames.join(',')].join('|');
    setSig('runStats', sSig, function () {
      $('runStatsBox').innerHTML =
        '<div class="statRow"><span>已胡牌</span><b class="gold">' + st.huCount + ' 次</b></div>' +
        '<div class="statRow"><span>最高番数</span><b>' + st.maxFan + ' 番</b></div>' +
        '<div class="statRow"><span>最高番种</span><b>' + (st.maxFanNames.length ? st.maxFanNames.join('、') : '—') + '</b></div>' +
        '<div class="statRow"><span>单次最大爆发</span><b>' + Math.round(st.maxHuTotalDamage) + '</b></div>' +
        '<div class="statRow"><span>击杀 / 漏怪</span><b>' + st.kills + ' / ' + st.leaks + '</b></div>';
    });
  }

  function renderStatus(snap) {
    const phase = snap.phase;
    let text = '';
    let cls = '';
    if (phase === 'battle') {
      text = '第 ' + snap.stage + ' 关战斗进行中 · 场上存活 <strong>' + snap.enemies.length + '</strong> 只 · 未出场 <strong>' + snap.spawnRemaining +
        '</strong> 只 · 已用 <strong>' + Math.floor(snap.waveTime) + '</strong> 秒';
      cls = 'battle';
    } else if (phase === 'waveClear') {
      text = '第 ' + snap.stage + ' 关已结算，点「开战」进入第 ' + (snap.stage + 1) + ' 关。';
    } else if (phase === 'gameover') {
      text = '本局结束，看一下结算面板吧。';
    } else {
      text = '准备阶段：买牌、摆阵，准备好后点击『开战』';
    }
    const sig = [phase, snap.stage, snap.enemies.length, snap.spawnRemaining, Math.floor(snap.waveTime), paused ? 1 : 0].join('|');
    setSig('status', sig, function () {
      const el = $('battleStatusBar');
      el.innerHTML = text;
      el.className = 'battleStatus' + (cls ? ' ' + cls : '');
    });

    const target = phase === 'waveClear' ? snap.stage + 1 : snap.stage;
    const startBtn = $('btnStartBattle');
    startBtn.disabled = phase === 'battle' || phase === 'gameover' || snap.pendingRelicChoices.length > 0;
    const label = phase === 'battle' ? '战斗中…' : phase === 'gameover' ? '本局已结束' : '开战 · 第 ' + target + ' 关';
    if (startBtn.textContent !== label) startBtn.textContent = label;

    const pauseBtn = $('btnPause');
    const pauseLabel = paused ? '继续' : '暂停';
    if (pauseBtn.textContent !== pauseLabel) pauseBtn.textContent = pauseLabel;

    $('btnAutoMerge').textContent = '自动合成：' + (snap.autoMerge ? '开' : '关');
    $('btnAutoMerge').className = 'btn toggle ' + (snap.autoMerge ? 'on' : 'off');
    $('btnAutoHu').textContent = '自动胡牌：' + (snap.autoHu ? '开' : '关');
    $('btnAutoHu').className = 'btn toggle ' + (snap.autoHu ? 'on' : 'off');
    $('btnSound').textContent = '音效：' + (soundOn ? '开' : '关');
    $('btnSound').className = 'btn toggle ' + (soundOn ? 'on' : 'off');
  }

  function renderBanner(snap) {
    const banner = $('waveResultBanner');
    if (snap.phase !== 'waveClear' || !snap.lastWaveResult) {
      if (!banner.classList.contains('hidden')) {
        banner.classList.add('hidden');
        banner.innerHTML = '';
      }
      return;
    }
    const r = snap.lastWaveResult;
    const sig = JSON.stringify(r);
    if (banner.dataset.sig === sig && !banner.classList.contains('hidden')) return;
    banner.dataset.sig = sig;
    const parts = ['工资+' + r.baseGold];
    if (r.interest) parts.push('利息+' + r.interest);
    if (r.streakBonus) parts.push((snap.winStreak > 0 ? '连胜' : '连败') + '+' + r.streakBonus);
    if (r.fanBonus) parts.push('番型+' + r.fanBonus);
    if (r.relicGold) parts.push('赏金+' + r.relicGold);
    if (r.killGold) parts.push('击杀掉金+' + r.killGold);
    const total = r.baseGold + r.interest + r.streakBonus + r.fanBonus + r.relicGold;
    const head = '第 ' + r.stage + ' 关' + (r.waveWin ? '守关成功！' : '守关失利（漏 ' + r.leaked + ' 只）') +
      ' ' + parts.join(' ') + ' · 波末合计 +' + total + ' 金';
    let next = '';
    const nextStage = r.stage + 1;
    if ((nextStage - 1) % 3 === 2 && !snap.endlessStarted && nextStage <= ((game.p && game.p.totalStages) || 24)) {
      next = '下一波是 Boss 关：词条会在开战时揭晓，留点钱补强再上。';
    } else if (snap.endlessStarted && (nextStage - 1) % 3 === 2) {
      next = '下一波是 Boss 关：无尽深处的词条更凶，注意补伤害。';
    }
    banner.innerHTML = head + (next ? '<span class="bannerNext">' + next + '</span>' : '');
    banner.classList.remove('hidden');
    banner.classList.toggle('lose', !r.waveWin);
  }

  function applySnapshot(snap) {
    lastSnapshot = snap;
    renderTop(snap);
    renderFans(snap);
    renderEvolutions(snap);
    renderBonus(snap);
    renderBench(snap);
    renderSelected(snap);
    renderShop(snap);
    renderRight(snap);
    renderStatus(snap);
    renderBanner(snap);
    syncModals(snap);
  }

  /* ================= 浮层 ================= */

  function syncModals(snap) {
    const gameover = snap.phase === 'gameover';
    if (gameover && gameoverToken !== gameoverKey(snap)) {
      gameoverToken = gameoverKey(snap);
      renderGameover(snap);
      saveRun();
    }
    const showGameover = gameover && !saveOpen;
    $('gameoverModal').classList.toggle('hidden', !showGameover);
    if (gameover) {
      $('helpModal').classList.add('hidden');
      $('relicModal').classList.add('hidden');
      if ($('levelModal')) $('levelModal').classList.add('hidden');
      $('saveModal').classList.toggle('hidden', !saveOpen);
      return;
    }
    $('helpModal').classList.toggle('hidden', !helpOpen);
    $('saveModal').classList.toggle('hidden', !saveOpen);
    const relicOpen = !helpOpen && !saveOpen && snap.pendingRelicChoices.length > 0;
    if (relicOpen) {
      renderRelicChoices(snap);
      $('relicModal').classList.remove('hidden');
    } else {
      $('relicModal').classList.add('hidden');
    }
    const levelOpen = !relicOpen && !helpOpen && !saveOpen && !levelLater && !snap.autoLevelUp && !!snap.levelChoices && snap.levelChoices.length > 0;
    if (levelOpen) {
      renderLevelChoices(snap);
      $('levelModal').classList.remove('hidden');
    } else {
      $('levelModal').classList.add('hidden');
    }
  }

  function renderLevelChoices(snap) {
    const list = snap.levelChoices || [];
    const sig = snap.level + '|' + list.map(function (c) { return c.id; }).join(',');
    setSig('levelChoices', sig, function () {
      $('levelModalTitle').textContent = '升到 Lv ' + snap.level + '！选择一项强化' + (snap.pendingLevelUps > 1 ? '（共 ' + snap.pendingLevelUps + ' 次可选）' : '');
      $('levelChoices').innerHTML = list.map(function (c, i) {
        return '<button type="button" class="level-choice" data-level-index="' + i + '">' +
          '<div class="lcKey">按 ' + (i + 1) + ' 选择</div>' +
          '<div class="lcName">' + c.name + '</div>' +
          '<div class="lcDesc">' + c.desc + '</div>' +
          '</button>';
      }).join('');
    });
  }

  function chooseLevelCard(index) {
    if (!game) return;
    const r = game.chooseLevelUp(index);
    if (r && r.ok) { sfxRelic(); levelLater = false; }
    else if (r && r.reason) showToast(r.reason, 'warn');
    commit();
  }

  function gameoverKey(snap) {
    return [snap.outcome, snap.stage, Math.round(snap.stats.gameTimeSec), snap.stats.huCount, snap.stats.kills].join('|');
  }

  function fmtClock(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(s / 60);
    return m + ' 分 ' + (s % 60) + ' 秒';
  }

  function renderRelicChoices(snap) {
    const list = snap.pendingRelicChoices;
    const sig = list.map(function (r) { return r.id; }).join(',');
    setSig('relicChoices', sig, function () {
      const glyphs = { gangBloom: '杠', baopai: '宝', richi: '直', haidilao: '海', interestUp: '息', cheapRefresh: '折', yiqi: '气', pengUp: '碰', windCharge: '风', bounty: '赏', wallUp: '墙', laizi: '癞' };
      $('relicChoices').innerHTML = list.map(function (r, i) {
        return '<button type="button" class="relic-choice" data-relic-index="' + i + '">' +
          '<span class="relicGlyph">' + (glyphs[r.id] || '宝') + '</span>' +
          '<span class="relicName">' + r.name + '</span>' +
          '<span class="relicDesc">' + r.desc + '</span>' +
          '<span class="relicKey">' + (i + 1) + '</span>' +
          '</button>';
      }).join('');
    });
  }

  function renderGameover(snap) {
    const victory = snap.outcome === 'victory';
    $('gameoverTitle').textContent = victory ? '闯关成功！' : '窑门失守 · 本局结束';
    let sub = victory ? '你守住了 24 关窑门，成功通关。' : '基地生命耗尽，本局结束。';
    if (!victory && snap.endlessStarted) sub += ' 主线 24 关已通关，无尽挑战止步第 ' + snap.stage + ' 关。';
    $('gameoverSub').textContent = sub;

    const st = snap.stats;
    const rows = [
      ['到达关卡', snap.endlessStarted ? ('无尽第 ' + snap.stage + ' 关') : ('第 ' + snap.stage + ' / ' + ((game.p && game.p.totalStages) || 24) + ' 关')],
      ['最终人口', snap.boardCount + ' / ' + snap.maxBoard],
      ['总胡牌次数', st.huCount + ' 次'],
      ['最高番数', st.maxFan + ' 番' + (st.maxFanNames.length ? '（' + st.maxFanNames.join('、') + '）' : '')],
      ['单次最大胡牌爆发', Math.round(st.maxHuTotalDamage) + ' 伤害'],
      ['击杀 / 漏怪', st.kills + ' / ' + st.leaks],
      ['本局战斗用时', fmtClock(st.gameTimeSec)]
    ];
    $('gameoverStats').innerHTML = rows.map(function (r) {
      return '<div class="statRow"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
    }).join('');

    let lineup = '';
    for (let i = 0; i < snap.board.length; i += 1) {
      const v = snap.board[i];
      if (!v) continue;
      lineup += '<div class="slotTag">' + tileHTML(v, { size: 'mini' }) + '<span>塔位 ' + (i + 1) + '</span></div>';
    }
    $('gameoverBoard').innerHTML = lineup || '<span class="relicEmpty">终局没有上阵棋子</span>';
    $('gameoverRelics').innerHTML = snap.relics.length
      ? snap.relics.map(function (r) { return '<span class="relicBadge" title="' + r.desc.replace(/"/g, '') + '">' + r.name + '</span>'; }).join('')
      : '<span class="relicEmpty">本局没有获得遗物</span>';

    $('gameoverRecord').textContent = recordBest(snap);

    $('btnContinueEndless').classList.toggle('hidden', !victory);
  }

  function recordBest(snap) {
    const prev = bestBefore || loadBest();
    const best = {
      bestStage: Math.max(Number(prev.bestStage) || 0, snap.stage),
      bestFan: Math.max(Number(prev.bestFan) || 0, snap.stats.maxFan),
      bestHuDamage: Math.max(Number(prev.bestHuDamage) || 0, Math.round(snap.stats.maxHuTotalDamage)),
      wins: (Number(prev.wins) || 0) + (snap.outcome === 'victory' ? 1 : 0),
      runs: (Number(prev.runs) || 0) + 1
    };
    writeLS(LS.best, JSON.stringify(best));
    bestBefore = best;
    const notes = [];
    if (snap.stats.maxFan > (Number(prev.bestFan) || 0)) notes.push('新纪录：最高番数 ' + snap.stats.maxFan + ' 番！');
    if (Math.round(snap.stats.maxHuTotalDamage) > (Number(prev.bestHuDamage) || 0)) notes.push('新纪录：单次胡牌爆发 ' + Math.round(snap.stats.maxHuTotalDamage) + ' 伤害！');
    if (snap.stage > (Number(prev.bestStage) || 0)) notes.push('新纪录：到达第 ' + snap.stage + ' 关！');
    const line = '最佳纪录：最高番 ' + best.bestFan + ' · 最佳到达第 ' + best.bestStage + ' 关 · 通关 ' + best.wins + ' 次';
    return line + (notes.length ? '　' + notes.join(' ') : '');
  }

  function renderHelp() {
    const steps = document.querySelectorAll('.helpStep');
    for (let i = 0; i < steps.length; i += 1) steps[i].classList.toggle('active', i === helpStep);
    $('helpStepDots').innerHTML = '<i class="' + (helpStep === 0 ? 'on' : '') + '"></i><i class="' + (helpStep === 1 ? 'on' : '') + '"></i><i class="' + (helpStep === 2 ? 'on' : '') + '"></i>';
    $('btnHelpNext').textContent = helpStep >= 2 ? '开始游戏' : '下一步';
  }

  function buildHelpArt() {
    const arrow = '<span class="helpArrow">＋</span>';
    $('helpArt0').innerHTML = tileHTML(defView(4, 1), { size: 'mini' }) + arrow + tileHTML(defView(4, 1), { size: 'mini' }) +
      '<span class="helpArrow">＝</span>' + tileHTML(defView(4, 2), { size: 'mini' });
    $('helpArt1').innerHTML = tileHTML(defView(0, 2), { size: 'mini' }) + tileHTML(defView(1, 2), { size: 'mini' }) +
      tileHTML(defView(2, 2), { size: 'mini' }) + '<span class="helpHint">一万 · 二万 · 三万 = 顺子</span>';
    $('helpArt2').innerHTML = tileHTML(defView(31, 2), { size: 'mini' }) + tileHTML(defView(32, 2), { size: 'mini' }) +
      tileHTML(defView(33, 2), { size: 'mini' }) + '<span class="helpHint">红中 · 发财 · 白板 = 大三元</span>';
  }

  function showToast(msg, kind) {
    const el = $('toast');
    el.textContent = msg;
    el.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  /* ================= 动作 ================= */

  function refreshNow() {
    if (!game) return;
    const snap = game.getSnapshot();
    applySnapshot(snap);
  }

  function commit() {
    saveRun();
    refreshNow();
  }

  function newRun(announce) {
    const seed = Math.floor(Math.random() * 0x7fffffff);
    game = new M.MahjongGame({ seed: seed });
    levelLater = false;
    selectedUid = null;
    paused = false;
    gameoverToken = null;
    fxClear();
    lastEnemyPos.clear();
    prevEnemyHp.clear();
    Object.keys(sigs).forEach(function (k) { delete sigs[k]; });
    Object.keys(expandedFans).forEach(function (k) { delete expandedFans[k]; });
    const hf = $('huFlash');
    hf.classList.add('hidden');
    hf.classList.remove('fade');
    saveRun();
    refreshNow();
    if (announce) showToast('新的一局开始：第 1 关，先挑一件遗物', 'good');
  }

  function selectUnit(uid) {
    if (!game || game.phase === 'gameover') return;
    const next = uid === null ? null : Number(uid);
    if (next !== null && !findAll(game.getSnapshot(), next)) return;
    selectedUid = next;
    sfxClick();
    refreshNow();
  }

  function deselect() {
    if (selectedUid === null) return;
    selectedUid = null;
    refreshNow();
  }

  function afterPlace(res) {
    selectedUid = null;
    if (res && res.merged) {
      const v = findAll(game.getSnapshot(), res.uid);
      sfxMerge();
      showToast('合成升星！' + (v ? (v.name + ' 升到 ' + v.star + ' 星') : '棋子升星'), 'good');
    } else {
      sfxPlace();
    }
    commit();
  }

  function handleTileClick(tile) {
    if (!game || game.phase === 'gameover') return;
    const uid = Number(tile.dataset.uid);
    const benchIndex = tile.dataset.benchIndex !== undefined ? Number(tile.dataset.benchIndex) : null;
    if (selectedUid !== null && selectedUid !== uid && benchIndex !== null) {
      const res = game.placeUnit(selectedUid, { type: 'bench', index: benchIndex });
      if (res.ok) afterPlace(res);
      else { showToast(res.reason, 'warn'); sfxDeny(); }
      return;
    }
    if (selectedUid === uid) {
      deselect();
      return;
    }
    selectUnit(uid);
  }

  function handleBenchEmpty(index) {
    if (!game || game.phase === 'gameover') return;
    if (selectedUid === null) {
      showToast('先点一张手牌，再点空格移动它', 'warn');
      return;
    }
    const res = game.placeUnit(selectedUid, { type: 'bench', index: index });
    if (res.ok) afterPlace(res);
    else { showToast(res.reason, 'warn'); sfxDeny(); }
  }

  function handleBoardSlot(index) {
    if (!game || !Number.isInteger(index) || game.phase === 'gameover') return;
    const snap = game.getSnapshot();
    const target = snap.board[index];
    if (selectedUid !== null) {
      const selIdx = unitIndexOnBoard(snap, selectedUid);
      const selBench = selIdx < 0;
      if (!selBench && selIdx === index) {
        deselect();
        return;
      }
      const res = game.placeUnit(selectedUid, { type: 'board', index: index });
      if (res.ok) {
        if (res.sameCell) { deselect(); return; }
        afterPlace(res);
      } else {
        showToast(res.reason, 'warn');
        sfxDeny();
      }
      return;
    }
    if (target) selectUnit(target.uid);
  }

  function buyFromShop(index) {
    if (!game) return;
    if (game.phase === 'battle') { showToast('战斗中不能买牌，等这波打完', 'warn'); sfxDeny(); return; }
    if (game.phase === 'gameover') return;
    const item = game.getSnapshot().shop[index];
    if (!item) { showToast('这一格已经买过了', 'warn'); sfxDeny(); return; }
    const res = game.buyShop(index);
    if (!res.ok) { showToast(res.reason, 'warn'); sfxDeny(); return; }
    const v = game.getSnapshot();
    if (res.merged) {
      const u = findAll(v, res.uid);
      sfxMerge();
      showToast('买下 ' + item.name + '，同名合成为 ' + (u ? u.star : 2) + ' 星！', 'good');
    } else {
      sfxBuy();
      showToast('买下 ' + item.name + '（' + item.cost + ' 金）', 'good');
    }
    commit();
  }

  function doHu() {
    if (!game) return;
    const res = game.triggerHu();
    if (!res.ok) { showToast(res.reason, 'warn'); sfxDeny(); return; }
    commit();
  }

  function chooseRelic(index) {
    if (!game) return;
    const res = game.chooseRelic(index);
    if (!res.ok) { showToast(res.reason, 'warn'); sfxDeny(); return; }
    sfxRelic();
    showToast('获得遗物：' + res.relic.name, 'good');
    commit();
  }

  function setSpeed(n) {
    const v = Math.max(1, Math.min(3, Number(n) || 1));
    speed = v;
    [1, 2, 3].forEach(function (k) {
      const b = $('speed' + k);
      if (b) b.classList.toggle('active', k === speed);
    });
    showToast('倍速：' + speed + '×', 'good');
  }

  function togglePause() {
    if (!game) return;
    paused = !paused;
    $('btnPause').textContent = paused ? '继续' : '暂停';
    accReal = 0;
    refreshNow();
  }

  function closeHelp() {
    helpOpen = false;
    tutorialDone = true;
    writeLS(LS.tutorial, '1');
    sfxClick();
    refreshNow();
  }

  function restartRun() {
    const btn = $('btnRestartRun');
    const nowMs = Date.now();
    if (nowMs - restartArmedAt > 4000) {
      restartArmedAt = nowMs;
      btn.textContent = '再点一次确认放弃本局';
      btn.classList.add('confirm');
      clearTimeout(restartTimer);
      restartTimer = setTimeout(function () {
        restartArmedAt = 0;
        btn.textContent = '放弃本局并重新开始';
        btn.classList.remove('confirm');
      }, 4000);
      showToast('再点一次「确认放弃本局」就会重开', 'warn');
      return;
    }
    restartArmedAt = 0;
    clearTimeout(restartTimer);
    btn.textContent = '放弃本局并重新开始';
    btn.classList.remove('confirm');
    newRun(true);
  }

  /* ================= 事件绑定 ================= */

  function bindEvents() {
    document.addEventListener('pointerdown', function () { ensureAudio(); }, true);
    document.addEventListener('keydown', function () { ensureAudio(); }, true);

    document.addEventListener('click', function (ev) {
      const t = ev.target;
      if (!t || !t.closest) return;

      const relicChoice = t.closest('.relic-choice');
      if (relicChoice) { chooseRelic(Number(relicChoice.dataset.relicIndex)); return; }

      const fanCard = t.closest('.fan-card');
      if (fanCard) {
        const id = fanCard.dataset.fanId;
        if (expandedFans[id]) delete expandedFans[id]; else expandedFans[id] = true;
        sfxClick();
        renderFans(lastSnapshot || game.getSnapshot());
        return;
      }

      const shopCard = t.closest('.shop-card');
      if (shopCard && shopCard.dataset.shopIndex !== undefined) {
        buyFromShop(Number(shopCard.dataset.shopIndex));
        return;
      }

      const tile = t.closest('.mj-tile');
      if (tile && tile.dataset.uid !== undefined) { handleTileClick(tile); return; }

      const benchSlot = t.closest('.bench-slot');
      if (benchSlot && benchSlot.dataset.benchIndex !== undefined) {
        handleBenchEmpty(Number(benchSlot.dataset.benchIndex));
        return;
      }

      const lvCard = t.closest('.level-choice');
      if (lvCard) { chooseLevelCard(Number(lvCard.dataset.levelIndex)); return; }

      const btn = t.closest('button');
      if (!btn) return;
      switch (btn.id) {
        case 'speed1': setSpeed(1); break;
        case 'speed2': setSpeed(2); break;
        case 'speed3': setSpeed(3); break;
        case 'btnPause': togglePause(); break;
        case 'btnAutoMerge': game.toggleAutoMerge(); sfxClick(); commit(); break;
        case 'btnAutoHu': game.toggleAutoHu(); sfxClick(); commit(); break;
        case 'btnAutoLevel': game.toggleAutoLevelUp(); levelLater = false; sfxClick(); commit(); break;
        case 'btnLevelPick': levelLater = false; sfxClick(); refreshNow(); break;
        case 'btnLevelLater': levelLater = true; sfxClick(); refreshNow(); break;
        case 'btnSound':
          soundOn = !soundOn;
          if (soundOn) { ensureAudio(); sfxClick(); }
          refreshNow();
          break;
        case 'btnHelp': helpOpen = true; helpStep = 0; renderHelp(); refreshNow(); break;
        case 'btnHelpNext':
          if (helpStep >= 2) closeHelp();
          else { helpStep += 1; renderHelp(); sfxClick(); }
          break;
        case 'btnCloseHelp': closeHelp(); break;
        case 'btnStartBattle': {
          if (game.phase === 'battle') { showToast('战斗已在进行中', 'warn'); break; }
          if (game.phase === 'gameover') { showToast('本局已结束，点「再来一局」重开', 'warn'); break; }
          if (game.pendingRelicChoices.length > 0) { showToast('请先选择一件遗物', 'warn'); break; }
          const res = game.startBattle();
          if (!res.ok) { showToast(res.reason, 'warn'); sfxDeny(); break; }
          paused = false;
          sfxClick();
          commit();
          break;
        }
        case 'btnRefreshShop': {
          const r = game.refreshShop();
          if (!r.ok) { showToast(r.reason, 'warn'); sfxDeny(); }
          else { sfxBuy(); showToast('商店已刷新（-' + r.cost + ' 金）', 'good'); commit(); }
          break;
        }
        case 'btnShopLock': {
          const r = game.toggleShopLock();
          sfxClick();
          showToast(r.shopLocked ? '商店已锁定，波末不会自动刷新' : '已解锁商店', 'good');
          commit();
          break;
        }
        case 'btnAutoArrange': {
          const r = game.autoArrange();
          if (!r.ok) { showToast(r.reason, 'warn'); sfxDeny(); }
          else if (r.movedCount > 0) { sfxPlace(); showToast('自动上阵 ' + r.movedCount + ' 只棋子', 'good'); commit(); }
          else { showToast('备战的牌都已经在场上，或没有可上阵的牌', 'warn'); }
          break;
        }
        case 'btnHu': doHu(); break;
        case 'btnSellSelected': {
          if (selectedUid === null) break;
          if (game.phase === 'battle') { showToast('开战后不能卖牌，等这波打完', 'warn'); break; }
          const res = game.sellUnit(selectedUid);
          if (!res.ok) { showToast(res.reason, 'warn'); sfxDeny(); }
          else { sfxSell(); selectedUid = null; showToast('卖牌 +' + res.refund + ' 金', 'good'); commit(); }
          break;
        }
        case 'btnDeselect': deselect(); break;
        case 'btnSaveExport': {
          saveOpen = true;
          $('importSaveText').value = game.serialize();
          sfxClick();
          refreshNow();
          showToast('已把当前对局写进文本框，可复制保存', 'good');
          break;
        }
        case 'btnImportSave': saveOpen = true; sfxClick(); refreshNow(); break;
        case 'btnCloseSave': saveOpen = false; refreshNow(); break;
        case 'btnConfirmImport': {
          const raw = $('importSaveText').value.trim();
          if (!raw) { showToast('文本框是空的，先粘贴一段存档', 'warn'); break; }
          try {
            const g = M.MahjongGame.deserialize(raw);
            if (!g || g.phase === 'gameover') throw new Error('存档已结束');
            game = g;
            selectedUid = null;
            paused = false;
            gameoverToken = null;
            saveOpen = false;
            Object.keys(sigs).forEach(function (k) { delete sigs[k]; });
            commit();
            showToast('已导入存档：第 ' + game.stage + ' 关', 'good');
            sfxRelic();
          } catch (e) {
            showToast('这段存档读不出来，确认是「导出存档」的全文', 'warn');
            sfxDeny();
          }
          break;
        }
        case 'btnRestartRun': restartRun(); break;
        case 'btnPlayAgain': sfxClick(); newRun(true); break;
        case 'btnContinueEndless': {
          const res = game.continueEndless();
          if (!res.ok) { showToast(res.reason, 'warn'); break; }
          sfxRelic();
          showToast('无尽挑战开始：第 ' + res.stage + ' 关', 'good');
          commit();
          break;
        }
        default: break;
      }
    });

    document.addEventListener('keydown', function (ev) {
      const tag = ev.target && ev.target.tagName;
      const typing = tag === 'TEXTAREA' || tag === 'INPUT';
      if (typing) return;
      if (ev.key === 'Escape') {
        if (!helpOpen && !saveOpen && $('relicModal').classList.contains('hidden')) deselect();
        return;
      }
      if (ev.key === ' ' || ev.code === 'Space') {
        if (!game || game.phase !== 'battle') return;
        if (!game.getSnapshot().canHu) return;
        ev.preventDefault();
        doHu();
        return;
      }
      if (ev.key >= '1' && ev.key <= '3' && !$('levelModal').classList.contains('hidden')) {
        ev.preventDefault();
        chooseLevelCard(Number(ev.key) - 1);
        return;
      }
      if (ev.key >= '1' && ev.key <= '3' && !$('relicModal').classList.contains('hidden')) {
        chooseRelic(Number(ev.key) - 1);
      }
    });

    canvas.addEventListener('pointerdown', function (ev) {
      ensureAudio();
      if (!game) return;
      const rect = canvas.getBoundingClientRect();
      const x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * LW;
      const y = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * LH;
      hoverSlot = slotHit(x, y);
      if (hoverSlot >= 0) handleBoardSlot(hoverSlot);
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (!game) return;
      const rect = canvas.getBoundingClientRect();
      const x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * LW;
      const y = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * LH;
      hoverSlot = slotHit(x, y);
    });
    canvas.addEventListener('pointerup', function () { /* 触摸抬手不额外处理 */ });
    canvas.addEventListener('pointerleave', function () { hoverSlot = -1; });
    canvas.addEventListener('pointercancel', function () { hoverSlot = -1; });

    window.addEventListener('resize', function () {
      resizeCanvas();
      Object.keys(sigs).forEach(function (k) { delete sigs[k]; });
      refreshNow();
    });
  }

  function slotHit(x, y) {
    let best = -1;
    let bestD = 52;
    for (let i = 0; i < SLOTS.length; i += 1) {
      const p = M.slotPos(i);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  /* ================= 事件 → 特效 ================= */

  function handleEvents(evs, snap, now) {
    for (let i = 0; i < evs.length; i += 1) {
      const ev = evs[i];
      switch (ev.type) {
        case 'hit': {
          const u = unitPosOf(snap, ev.uid);
          const t = enemyPosOf(snap, ev.target);
          if (u && t) {
            const v = unitViewOf(snap, ev.uid);
            const style = shotStyleFor(v);
            pushShot(u, t, style);
            if (v && (v.suit === 'tong' || v.id === 32 || v.id === 33)) {
              pushRing(t.x, t.y, 3, v.suit === 'tong' ? 22 : 13, v.id === 32 ? 'rgba(255,215,90,0.85)' : 'rgba(240,140,60,0.8)', 0.34);
            }
          }
          break;
        }
        case 'skill': {
          const u = unitPosOf(snap, ev.uid);
          const v = unitViewOf(snap, ev.uid);
          if (u) {
            pushRing(u.x, u.y + 12, 6, v && v.star >= 3 ? 52 : 42, 'rgba(255,214,140,0.9)', 0.45);
            sfxSkill();
          }
          if (!u || !v) break;
          if (ev.skill === 'tong') {
            const tg = ev.targets || [];
            for (let k = 0; k < tg.length; k += 1) {
              const t = enemyPosOf(snap, tg[k]);
              if (t) pushRing(t.x, t.y, 6, 56, 'rgba(240,140,60,0.9)', 0.5, 2.8);
            }
          } else if (ev.skill === 'wan' || ev.skill === 'feng' || ev.skill === 'zhong') {
            const tg = ev.targets || (ev.target !== undefined ? [ev.target] : []);
            for (let k = 0; k < tg.length; k += 1) {
              const t = enemyPosOf(snap, tg[k]);
              if (!t) continue;
              if (ev.skill === 'feng') pushShot(u, t, { color: '#58B896', w: 2.2, dur: 0.28, kind: 'arc' });
              else if (ev.skill === 'zhong') pushShot(u, t, { color: '#FF6A4E', w: 5, dur: 0.22 });
              else pushShot(u, t, { color: '#FFD27A', w: 3.2, dur: 0.2 });
            }
          } else if (ev.skill === 'tiao') {
            pushParticles(u.x, u.y - 10, 6, '#6FD3C4', 60);
          } else if (ev.skill === 'fa') {
            pushParticles(u.x, u.y - 6, 8, '#FFD75A', 70);
            if (ev.gold > 0) pushNum(u.x, u.y - 34, '+' + ev.gold + ' 金', 13, '#FFD75A');
          } else if (ev.skill === 'bai') {
            pushRing(u.x, u.y + 10, 8, 34, 'rgba(159,227,210,0.9)', 0.5, 2.2);
            if (ev.heal > 0) pushNum(u.x, u.y - 34, '+' + ev.heal, 13, '#A9EFD3');
          }
          break;
        }
        case 'hu': {
          showHuFlash(ev);
          break;
        }
        case 'leak': {
          gateFlashUntil = now + 620;
          lifeFlashEnd = now + 760;
          sfxLeak();
          const endP = PATH[PATH.length - 1];
          pushRing(endP[0] * LW, endP[1] * LH, 12, 86, 'rgba(255,70,48,0.9)', 0.6, 3);
          break;
        }
        case 'gang': {
          sfxGang();
          const u = unitPosOf(snap, ev.uid);
          if (u) {
            pushRing(u.x, u.y + 10, 8, 96, 'rgba(255,214,140,0.95)', 0.7, 3);
            pushParticles(u.x, u.y - 8, 18, '#FFD27A', 140);
          }
          showToast('杠上开花！' + (ev.star >= 4 ? '升到 4 星' : '棋子升星'), 'good');
          break;
        }
        case 'xp': {
          if (now - lastXpFxAt > 110) {
            lastXpFxAt = now;
            pushParticles(LW * 0.5 + (Math.random() - 0.5) * 260, 46, 2, '#7EF2B0', 60);
          }
          break;
        }
        case 'levelUp': {
          pushRing(LW * 0.5, 72, 20, 170, 'rgba(126,242,176,0.95)', 0.75, 3);
          pushParticles(LW * 0.5, 80, 22, '#FFD27A', 170);
          sfxRelic();
          if (ev.auto && ev.pickedName) showToast('升到 Lv ' + ev.level + '：' + ev.pickedName, 'good');
          else showToast('升到 Lv ' + ev.level + '！挑一项强化', 'good');
          break;
        }
        case 'evolve': {
          pushRing(LW * 0.5, LH * 0.5, 30, 330, 'rgba(255,205,90,0.95)', 0.85, 4);
          pushParticles(LW * 0.5, LH * 0.5, 40, '#FFE08A', 260);
          shakeUntil = performance.now() + 260;
          sfxGang();
          showToast('进化觉醒：' + ev.name + '！效果全场永久生效', 'good');
          break;
        }
        case 'evoShot': {
          const u = unitPosOf(snap, ev.uid);
          const shots = ev.shots || [];
          if (u) {
            for (let k = 0; k < shots.length; k += 1) {
              pushShot(u, { x: shots[k].x, y: shots[k].y }, { color: '#FFE07A', w: 3, dur: 0.2 });
            }
          }
          break;
        }
        case 'evoBlast': {
          if (ev.kind === 'kezi') {
            pushRing(ev.x, ev.y, 8, ev.r || 80, 'rgba(255,170,60,0.95)', 0.4, 3);
            pushParticles(ev.x, ev.y, 12, '#FFB84D', 140);
          } else if (ev.kind === 'sanyuan') {
            const pts = ev.points || [];
            for (let k = 0; k < pts.length; k += 1) {
              const p = pts[k];
              pushShot({ x: p.x, y: Math.max(0, p.y - 190) }, { x: p.x, y: p.y }, { color: '#FFE066', w: 5, dur: 0.26 });
              pushRing(p.x, p.y, 4, 38, 'rgba(255,224,102,0.9)', 0.35, 2.5);
            }
          } else if (ev.kind === 'man') {
            pushRing(LW * 0.5, LH * 0.5, 40, 400, 'rgba(126,242,176,0.85)', 0.6, 3.5);
          }
          break;
        }
        case 'buy': sfxBuy(); break;
        case 'merge': sfxMerge(); break;
        case 'sell': sfxSell(); break;
        case 'refresh': sfxBuy(); break;
        case 'relic': sfxRelic(); break;
        case 'waveEnd':
          if (ev.waveWin) sfxWin(); else sfxLose();
          break;
        case 'waveStart':
          fxClear();
          break;
        case 'gameover':
          saveRun();
          break;
        default: break;
      }
    }
  }

  function showHuFlash(ev) {
    const sub = (ev.fanNames && ev.fanNames.length)
      ? (ev.fanNames.join(' + ') + ' · ' + ev.fan + ' 番！')
      : (ev.fan + ' 番 胡牌！');
    $('huFlashSub').textContent = sub;
    $('huFlashDmg').textContent = '总伤害 ' + (ev.dmgPerEnemy * ev.targetCount) + ' · 单敌 ' + ev.dmgPerEnemy + ' × ' + ev.targetCount + ' 只';
    const el = $('huFlash');
    el.classList.remove('hidden', 'fade');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    shakeUntil = performance.now() + 320;
    pushParticles(LW / 2, LH * 0.5, 46, '#FFCF6A', 240);
    pushRing(LW / 2, LH * 0.5, 20, 300, 'rgba(255,196,110,0.9)', 0.75, 3.2);
    sfxHu();
    clearTimeout(huHideTimer);
    huHideTimer = setTimeout(function () {
      const e2 = $('huFlash');
      e2.classList.add('fade');
      setTimeout(function () { e2.classList.add('hidden'); e2.classList.remove('fade'); }, 520);
    }, 1400);
  }

  function syncDamageNumbers(snap) {
    for (let i = 0; i < snap.enemies.length; i += 1) {
      const e = snap.enemies[i];
      const prev = prevEnemyHp.get(e.uid);
      if (prev !== undefined && e.hp < prev - 0.5) {
        const dmg = Math.round(prev - e.hp);
        if (dmg > 0) {
          const big = dmg >= 60;
          pushNum(e.x + (Math.random() - 0.5) * 8, e.y - 18, String(dmg), big ? 18 : dmg >= 25 ? 14 : 11, big ? '#FFD46A' : 'rgba(255,250,240,0.95)');
        }
      }
      prevEnemyHp.set(e.uid, e.hp);
      lastEnemyPos.set(e.uid, { x: e.x, y: e.y });
    }
    if (prevEnemyHp.size > 400) {
      const alive = {};
      for (let i = 0; i < snap.enemies.length; i += 1) alive[snap.enemies[i].uid] = 1;
      prevEnemyHp.forEach(function (v, k) { if (!alive[k]) prevEnemyHp.delete(k); });
    }
    if (lastEnemyPos.size > 600) {
      const alive2 = {};
      for (let i = 0; i < snap.enemies.length; i += 1) alive2[snap.enemies[i].uid] = 1;
      lastEnemyPos.forEach(function (v, k) { if (!alive2[k]) lastEnemyPos.delete(k); });
    }
  }

  /* ================= 主循环 ================= */

  function frame(ts) {
    rafId = window.requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let dtReal = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dtReal > 0.25) dtReal = 0.05;
    if (!game) return;

    if (!paused && !document.hidden && game.phase !== 'gameover') {
      accReal += dtReal;
      let steps = 0;
      while (accReal >= 0.05 && steps < 6) {
        game.step(0.05 * speed);
        accReal -= 0.05;
        steps += 1;
      }
    } else {
      accReal = 0;
    }

    const events = game.drainEvents();
    const snap = game.getSnapshot();
    handleEvents(events, snap, ts);
    syncDamageNumbers(snap);
    applySnapshot(snap);
    stepFx(dtReal);
    drawBoard(snap, ts);
    autoSave(ts);
  }

  function autoSave(now) {
    if (!game || game.phase === 'gameover') return;
    if (now - lastSaveTs < 2000) return;
    lastSaveTs = now;
    saveRun();
  }

  /* ================= 启动 ================= */

  function boot() {
    resizeCanvas();
    tutorialDone = !!readLS(LS.tutorial);
    bestBefore = loadBest();
    buildHelpArt();

    let restored = false;
    const raw = readLS(LS.save);
    if (raw) {
      try {
        const g = M.MahjongGame.deserialize(raw);
        if (g && g.phase !== 'gameover') { game = g; restored = true; }
      } catch (e) { game = null; }
    }
    if (!game) game = new M.MahjongGame({ seed: Math.floor(Math.random() * 0x7fffffff) });

    helpOpen = !tutorialDone;
    helpStep = 0;
    renderHelp();
    bindEvents();
    refreshNow();
    window.requestAnimationFrame(frame);

    if (restored) {
      showToast('已恢复上次未完成的第 ' + game.stage + ' 关对局', 'good');
    } else if (tutorialDone) {
      showToast('新开一局：先挑一件遗物再开战', 'good');
    }
  }

  window.__mjApp = {
    get game() { return game; },
    snapshot: function () { return game.getSnapshot(); },
    selectUnit: selectUnit,
    clickBoardSlot: handleBoardSlot,
    startNewRun: function () { newRun(true); },
    setSpeed: setSpeed,
    version: 1
  };

  boot();
})();
