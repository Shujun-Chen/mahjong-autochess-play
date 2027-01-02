/* Canvas 渲染：塔防地图 + 640x72 折叠状态条预览 */
(function () {
  'use strict';
  const C = window.TDSim.consts;

  function drawStrongIcon(ctx, type, x, y, s, color) {
    ctx.save();
    ctx.fillStyle = color || '#F7CF99';
    ctx.strokeStyle = color || '#F7CF99';
    ctx.lineWidth = 2;
    if (type === '护甲') {
      ctx.strokeRect(x - s * 0.45, y - s * 0.45, s * 0.9, s * 0.9);
      ctx.fillRect(x - s * 0.25, y - s * 0.25, s * 0.5, s * 0.5);
    } else if (type === '快速') {
      ctx.beginPath();
      ctx.moveTo(x + s * 0.55, y); ctx.lineTo(x - s * 0.45, y - s * 0.5); ctx.lineTo(x - s * 0.45, y + s * 0.5);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(x - s * 0.2, y - s * 0.55); ctx.lineTo(x + s * 0.3, y); ctx.lineTo(x - s * 0.2, y + s * 0.55); ctx.lineTo(x - s * 0.7, y); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + s * 0.4, y - s * 0.45); ctx.lineTo(x + s * 0.85, y); ctx.lineTo(x + s * 0.4, y + s * 0.45); ctx.lineTo(x - s * 0.05, y); ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawGame(g, canvas, selectedSlot) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const sx = W / 640, sy = H / 420;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    // 暖色暗角背景
    const grd = ctx.createRadialGradient(W * 0.45, H * 0.45, W * 0.05, W * 0.5, H * 0.5, W * 0.65);
    grd.addColorStop(0, 'rgba(51,36,26,0.55)');
    grd.addColorStop(1, 'rgba(5,8,13,0.95)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);

    // S 形路径
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    C.PATH_POINTS.forEach((p, i) => { if (i === 0) ctx.moveTo(p[0] * W, p[1] * H); else ctx.lineTo(p[0] * W, p[1] * H); });
    ctx.strokeStyle = 'rgba(184,122,78,0.28)'; ctx.lineWidth = 22 * sx; ctx.stroke();
    ctx.strokeStyle = 'rgba(20,16,17,0.9)'; ctx.lineWidth = 16 * sx; ctx.stroke();

    // 终点窑位暖光（随主窑外观档衰减 alpha）
    const endP = C.PATH_POINTS[C.PATH_POINTS.length - 1];
    const mainWear = g.wear['主窑'];
    const lightAlpha = [0.85, 0.55, 0.32, 0.1][mainWear];
    const kg = ctx.createRadialGradient(endP[0] * W, endP[1] * H, 2, endP[0] * W, endP[1] * H, 52 * sx);
    kg.addColorStop(0, 'rgba(247,207,153,' + lightAlpha + ')');
    kg.addColorStop(1, 'rgba(184,122,78,0)');
    ctx.fillStyle = kg;
    ctx.beginPath(); ctx.arc(endP[0] * W, endP[1] * H, 52 * sx, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#F7CF99';
    ctx.font = `${12 * sx}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('主窑·' + C.WEAR_TIERS[mainWear], endP[0] * W, endP[1] * H - 26 * sy);

    // 塔位
    const slots = g.slotPositions(W, H);
    for (const sl of slots) {
      const t = g.towers.find(x => x.slotIndex === sl.index);
      const sel = sl.index === selectedSlot;
      if (!t) {
        ctx.setLineDash([5 * sx, 4 * sx]);
        ctx.strokeStyle = sel ? '#F7CF99' : 'rgba(184,122,78,0.55)';
        ctx.lineWidth = sel ? 2.5 * sx : 1.4 * sx;
        ctx.beginPath(); ctx.arc(sl.x, sl.y, 14 * sx, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = sel ? '#F7CF99' : 'rgba(207,168,134,0.7)';
        ctx.font = `${11 * sx}px sans-serif`;
        ctx.fillText('位' + (sl.index + 1), sl.x, sl.y + 4 * sy);
      } else {
        const st = g.towerStats(t.base, t.branch, t.level, t.artifacts, t.fused, t.pairs || []);
        if (sel) {
          ctx.strokeStyle = 'rgba(247,207,153,0.35)';
          ctx.setLineDash([6 * sx, 5 * sx]); ctx.lineWidth = 1.5 * sx;
          ctx.beginPath(); ctx.arc(sl.x, sl.y, st.range * sx, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
        }
        const bColor = t.branch === '破甲' ? '#F7CF99' : t.branch === '速射' ? '#DDA36E' : '#B87A4E';
        ctx.fillStyle = 'rgba(20,16,17,0.95)';
        ctx.strokeStyle = bColor; ctx.lineWidth = (sel ? 3 : 2) * sx;
        ctx.beginPath();
        if (t.base === '连射') ctx.rect(sl.x - 12 * sx, sl.y - 12 * sy, 24 * sx, 24 * sy);
        else ctx.arc(sl.x, sl.y, 13 * sx, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        if (t.fused) {
          ctx.strokeStyle = '#F7CF99'; ctx.lineWidth = 2 * sx;
          ctx.beginPath(); ctx.arc(sl.x, sl.y, 18 * sx, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.fillStyle = bColor;
        ctx.font = `bold ${11 * sx}px sans-serif`;
        ctx.fillText(t.base[0] + '·' + t.branch[0], sl.x, sl.y + 4 * sy);
        ctx.fillStyle = '#F7CF99'; ctx.font = `${10 * sx}px sans-serif`;
        const slotN = t.artifacts.length + (t.pairs ? t.pairs.length : 0);
        const pairN = t.pairs ? t.pairs.length : 0;
        ctx.fillText('Lv' + t.level + (slotN ? ' 槽' + slotN : '') + (pairN ? ' 对子' : '') + (t.fused ? ' 合' : ''), sl.x, sl.y + 29 * sy);
      }
    }

    // 敌人（形状区分）
    for (const e of g.enemies) {
      const p = C.pointAtProgress(e.progress, W, H);
      if (e.type === '小怪') {
        ctx.fillStyle = '#B87A4E';
        ctx.beginPath(); ctx.arc(p.x, p.y, 5 * sx, 0, Math.PI * 2); ctx.fill();
      } else {
        drawStrongIcon(ctx, e.type, p.x, p.y, 14 * sx);
      }
      if (e.hp < e.maxHp) {
        const bw = 18 * sx;
        ctx.fillStyle = '#090A0E'; ctx.fillRect(p.x - bw / 2, p.y - 14 * sy, bw, 3 * sy);
        ctx.fillStyle = '#F7CF99'; ctx.fillRect(p.x - bw / 2, p.y - 14 * sy, bw * Math.max(0, e.hp / e.maxHp), 3 * sy);
      }
    }

    // 左上信息叠加
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(5,8,13,0.7)'; ctx.fillRect(8 * sx, 8 * sy, 250 * sx, 42 * sy);
    ctx.fillStyle = '#F7CF99'; ctx.font = `${11 * sx}px sans-serif`;
    const phasePct = Math.round(Math.min(1, g.cycleElapsed / g.currentCycleSeconds()) * 100);
    ctx.fillText('局号 ' + g.runNumber + '  周期第' + (g.cycleIndex + 1) + '轮(' + phasePct + '%)  难度 ' + g.difficulty, 14 * sx, 24 * sy);
    ctx.fillStyle = '#cfa886';
    ctx.fillText('游戏时间 ' + g.formatClock(g.timeGame) + (g.isUnfocused ? '  [失焦1/4速]' : ''), 14 * sx, 42 * sy);

    // 左下六模块档位条
    ctx.font = `${10.5 * sx}px sans-serif`;
    C.MODULES.forEach((m, i) => {
      const bx = 12 * sx + i * 103 * sx, by = H - 34 * sy;
      ctx.fillStyle = 'rgba(9,10,14,0.85)'; ctx.fillRect(bx, by, 98 * sx, 26 * sy);
      ctx.strokeStyle = 'rgba(184,122,78,0.35)'; ctx.lineWidth = sx; ctx.strokeRect(bx, by, 98 * sx, 26 * sy);
      ctx.fillStyle = g.wear[m] === 3 ? '#e37d5a' : g.wear[m] === 2 ? '#f2b56b' : '#cfa886';
      ctx.fillText(m + ':' + C.WEAR_TIERS[g.wear[m]] + (g.runWear[m] === 3 ? '*' : ''), bx + 5 * sx, by + 17 * sy);
    });
    ctx.restore();
  }

  // 画布自绘圆角必须与 CSS 裁切半径同源，否则两层不同心，四角会被裁出缺口。
  // 这里读元素计算后的 border-radius，再按显示缩放换算回画布像素。
  function canvasRadius(canvas, fallbackCssPx) {
    const cssPx = parseFloat(getComputedStyle(canvas).borderTopLeftRadius);
    if (!isFinite(cssPx)) return fallbackCssPx;
    const rect = canvas.getBoundingClientRect();
    const scale = rect.width > 0 ? canvas.width / rect.width : 1;
    return cssPx * scale;
  }

  function drawStatusBar(g, canvas) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height, u = W / 640; // 640x72 逻辑像素放大 2 倍
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#090A0E'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(184,122,78,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(2, 2, W - 4, H - 4, canvasRadius(canvas, 24)); ctx.stroke();

    // 四块布局（0-150, 150-315, 315-470, 470-640），分界线虚线辅助观察宽度分配
    ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(184,122,78,0.25)';
    [150, 315, 470].forEach(x => { ctx.beginPath(); ctx.moveTo(x * u, 8); ctx.lineTo(x * u, H - 8); ctx.stroke(); });
    ctx.setLineDash([]);

    ctx.textBaseline = 'middle';
    // 段1：难度 / 窑 / 塔位
    ctx.fillStyle = '#F7CF99'; ctx.font = `bold ${11 * u}px sans-serif`;
    ctx.fillText('难度 ' + g.difficulty + '  塔 ' + g.towers.length + '/' + g.p.maxSlots, 10 * u, 24 * u);
    ctx.fillStyle = '#cfa886'; ctx.font = `${10.5 * u}px sans-serif`;
    ctx.fillText('主窑' + C.WEAR_TIERS[g.wear['主窑']] + ' 周期' + Math.round(g.currentCycleSeconds()) + 's', 10 * u, 52 * u);

    // 段2：操作区（两个小格 + 横向冷却条 + 秒数）
    ctx.font = `${10 * u}px sans-serif`;
    ctx.fillStyle = '#cfa886'; ctx.fillText('操作', 160 * u, 20 * u);
    for (let i = 0; i < g.p.maxReserve; i++) {
      const on = i < Math.min(g.reserve, g.p.maxReserve);
      ctx.fillStyle = on ? '#F7CF99' : '#141011';
      ctx.strokeStyle = '#B87A4E';
      ctx.fillRect((190 + i * 22) * u, 13 * u, 17 * u, 13 * u);
      ctx.strokeRect((190 + i * 22) * u, 13 * u, 17 * u, 13 * u);
    }
    if (g.reserve > g.p.maxReserve) {
      ctx.fillStyle = '#F7CF99';
      ctx.fillText('+' + (g.reserve - g.p.maxReserve), 236 * u, 20 * u);
    }
    // 冷却横条
    const cdX = 160 * u, cdY = 40 * u, cdW = 135 * u, cdH = 10 * u;
    ctx.fillStyle = '#141011'; ctx.fillRect(cdX, cdY, cdW, cdH);
    ctx.fillStyle = '#B87A4E'; ctx.fillRect(cdX, cdY, cdW * (g.reserve >= g.p.maxReserve ? 1 : Math.min(1, g.cooldown / g.effectiveCooldownSeconds())), cdH);
    ctx.strokeStyle = 'rgba(184,122,78,0.5)'; ctx.strokeRect(cdX, cdY, cdW, cdH);
    ctx.fillStyle = '#F7CF99'; ctx.font = `${9.5 * u}px sans-serif`;
    ctx.fillText(g.reserve >= g.p.maxReserve ? '满' : Math.ceil(g.cdNeedRemaining || (g.effectiveCooldownSeconds() - g.cooldown)) + 's', 300 * u, 45 * u);

    // 段3：强怪预告
    const prev = g.nextStrongPreview();
    drawStrongIcon(ctx, prev.type, 330 * u, 24 * u, 16 * u);
    ctx.fillStyle = '#F7CF99'; ctx.font = `bold ${10.5 * u}px sans-serif`;
    ctx.fillText(prev.type + '型', 346 * u, 24 * u);
    ctx.fillStyle = '#cfa886'; ctx.font = `${10 * u}px sans-serif`;
    ctx.fillText(Math.ceil(prev.inSeconds) + 's 后', 324 * u, 51 * u);

    // 段4：叠层预告（下一张与剩余周期）+ 栈道异常文字
    ctx.fillStyle = '#F7CF99'; ctx.font = `${10 * u}px sans-serif`;
    if (g.p.artifactEnabled) g.ensureArtifactDeck(g.artifactCursor + 1);
    const artOk = g.p.artifactEnabled && g.artifactCursor < g.artifactDeck.length;
    const nextId = artOk ? g.artifactDeck[g.artifactCursor] : -1;
    const nextName = nextId >= 0 ? g.artifactDefs.find(a => a.id === nextId).name : (g.p.artifactEnabled ? '待发' : '叠层关');
    ctx.fillText('下张:' + nextName, 478 * u, 20 * u);
    ctx.fillStyle = '#cfa886'; ctx.font = `${9.5 * u}px sans-serif`;
    ctx.fillText('剩 ' + Math.ceil(g.p.artifactEnabled ? Math.max(0, g.p.artifactEveryCycles - (g._artifactCycleAcc || 0)) : 0) + ' 周期', 478 * u, 38 * u);
    ctx.fillStyle = g.wear['栈道'] >= 2 ? '#e37d5a' : '#B87A4E';
    ctx.fillText(g.wear['栈道'] > 0 ? '栈道异常:' + C.WEAR_TIERS[g.wear['栈道']] : '栈道正常', 478 * u, 57 * u);
    ctx.restore();
  }


  function drawCurves(canvas, history) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#090A0E'; ctx.fillRect(0, 0, W, H);
    // 网格线
    ctx.strokeStyle = 'rgba(184,122,78,0.15)'; ctx.lineWidth = 1;
    for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(0, H * k / 4); ctx.lineTo(W, H * k / 4); ctx.stroke(); }
    if (!history || history.length < 2) {
      ctx.fillStyle = '#cfa886'; ctx.font = '20px sans-serif';
      ctx.fillText('采样中：随游戏推进自动绘制曲线（蓝灰=难度、金=金币千、橙=怪数）', 20, H / 2);
      ctx.restore(); return;
    }
    const maxD = Math.max(5, ...history.map(p => p.d));
    const maxG = Math.max(10, ...history.map(p => p.g));
    const maxE = Math.max(20, ...history.map(p => p.e));
    function plot(key, maxV, color) {
      ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.beginPath();
      history.forEach((p, i) => {
        const x = (i / (history.length - 1)) * (W - 20) + 10;
        const y = H - 12 - (p[key] / maxV) * (H - 32);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    plot('d', maxD, '#9fb6c8');
    plot('g', maxG, '#F7CF99');
    plot('e', maxE, '#d98b4f');
    ctx.fillStyle = '#9fb6c8'; ctx.font = '16px sans-serif';
    ctx.fillText('难度峰值 ' + maxD + (history[history.length - 1].d ? '（当前 ' + history[history.length - 1].d + '）' : ''), 12, 22);
    ctx.fillStyle = '#F7CF99';
    ctx.fillText('金币峰值 ' + maxG.toFixed(0) + 'k', 300, 22);
    ctx.fillStyle = '#d98b4f';
    ctx.fillText('怪数峰值 ' + maxE, 520, 22);
    ctx.restore();
  }

  window.TDRender = { drawGame, drawStatusBar, drawCurves };
})();
