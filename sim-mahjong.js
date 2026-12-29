/* 自走棋麻将纯逻辑核心：牌池、商店、棋盘、战斗、番型与胡牌（依赖 sim-const.js） */
(function (root) {
  'use strict';
  if (!root.TDSimConst && typeof require === 'function') require('./sim-const.js');
  const C = root.TDSimConst;
  if (!C) throw new Error('TDSimConst must be available before sim-mahjong.js');

  const LOGIC_W = 1000, LOGIC_H = 560;
  const DT = 0.05;
  const BOARD_SIZE = 9, BENCH_SIZE = 10, SHOP_SIZE = 5;

  // 逻辑画布上的固定塔位（nx/ny 归一化，像素 = nx*LOGIC_W / ny*LOGIC_H）
  const BOARD_SLOTS = [
    { index: 0, nx: 0.15, ny: 0.36 },
    { index: 1, nx: 0.31, ny: 0.09 },
    { index: 2, nx: 0.33, ny: 0.39 },
    { index: 3, nx: 0.63, ny: 0.28 },
    { index: 4, nx: 0.41, ny: 0.43 },
    { index: 5, nx: 0.09, ny: 0.68 },
    { index: 6, nx: 0.34, ny: 0.66 },
    { index: 7, nx: 0.58, ny: 0.62 },
    { index: 8, nx: 0.80, ny: 0.48 },
  ];
  function slotPos(index) {
    const s = BOARD_SLOTS[index] || BOARD_SLOTS[0];
    return { x: s.nx * LOGIC_W, y: s.ny * LOGIC_H };
  }

  // 路径像素总长：按逻辑画布尺寸精确累加相邻点欧氏距离
  const pathLengthPx = (function () {
    let total = 0;
    for (let i = 1; i < C.PATH_POINTS.length; i++) {
      const a = C.PATH_POINTS[i - 1], b = C.PATH_POINTS[i];
      total += Math.hypot((b[0] - a[0]) * LOGIC_W, (b[1] - a[1]) * LOGIC_H);
    }
    return total;
  })();

  const DEFAULT_MJ_PARAMS = {
    totalStages: 24,
    initialGold: 10, initialLife: 100, maxLife: 100,
    waveBaseGold: 5, interestPer: 10, interestCap: 5, interestCapRelic: 8,
    shopRefreshCost: 2, shopRefreshCostRelic: 1,
    baseFan: 2,
    starMul: [0, 1, 1.7, 2.4, 3.3],
    starRateMul: [0, 1, 1.05, 1.1, 1.18],
    shunziCap: 5, shunziRateBonus: 0.15, shunziDmgBonus: 0.08,
    shunziRateBonusRelic: 0.30, shunziDmgBonusRelic: 0.14,
    pengpengDmg: 0.30, pengpengCrit: 0.15, pengpengDmgRelicAdd: 0.25, pengpengCritRelicAdd: 0.10,
    qingyiseMul: 1.2, hunyiseMul: 1.25,
    dayuansanEnergy: 0.4, dayuansanGold: 4,
    sifengSlow: 0.18, sifengCrit: 0.15,
    yaojiuHpRatio: 0.5, yaojiuMul: 1.35,
    kezi3Bonus: 0.06, kezi4Bonus: 0.12,
    critBase: 0.05, critMul: 1.6, critCap: 0.85,
    splashRatio: 0.65,
    manaMax: 100, manaPerHit: 9, manaPerKill: 8, manaPerSec: 2.5,
    starChargedManaMul: 1.35,
    faRateBuff: 0.25, faRateBuffSec: 5, faGoldCapPerWave: 12,
    baiHealCapPerWave: 20, baiManaRestore: 35,
    windSlowPct: 0.28, windSlowSec: 1.6,
    windArmorBreak: 12, windArmorBreakSec: 3,
    windSkillSlowPct: 0.45, windSkillSlowSec: 3.5,
    windSkillArmorBreak: 20, windSkillArmorBreakSec: 5,
    tiaoSlowPct: 0.25, tiaoSlowSec: 1.5,
    huGaugeMax: 100, huGaugePerSec: 1.2, huGaugeKillSmall: 1.0, huGaugeKillElite: 4, huGaugeKillBoss: 12, huBaseDamage: 95, huDmgBonus: 0,
    gangEnergy: 25, gangBlastBase: 150,
    gangBloomEnergy: 20, gangBloomGold: 3, gangBloomDmgRatio: 0.6,
    gangFreeTileGold: 5,
    laiziExtraGold: 3,
    enemyHpBase: 113, enemyHpGrowth: 1.187, bossHpMul: 16, enemyArmorBase: 6, enemyArmorPerStage: 1.8,
    smallBountyChance: 0.25, bountyRelicChance: 0.5, bountyRelicGold: 2,
    haidilaoMul: 1.35, haidilaoThreshold: 3,
    slowCap: 0.65, slowFactorFloor: 0.35,
    waveMaxDuration: 180,
    waveLeakCapBase: 23, waveLeakCapPerStage: 0.55,
    vsEnabled: true, autoLevelUp: true,
    xpSmall: 2, xpElite: 8, xpBoss: 30, xpSplit: 1,
    levelExpBase: 20, levelExpStep: 10, levelMax: 32, xpFanScale: 0.08,
    vsDmgPerStack: 0.06, vsRatePerStack: 0.05, vsRangePerStack: 0.08, vsCritPerStack: 0.04,
    vsHuDmgPerStack: 0.12, vsHuGainPerStack: 0.08, vsSuitDmgPerStack: 0.15,
    vsLifeHeal: 12, vsLifeMaxAdd: 8, vsGoldGrant: 10, vsRefreshTokens: 2, vsTicketStar: 1,
    evoShunziSubRatio: 0.5, evoKeziProcChance: 0.35, evoKeziSplashMul: 0.6,
    evoSanyuanRatio: 0.8, evoFengSlowExtra: 0.15, evoFengManaGive: 20,
    evoFaHitMod: 3, evoHuWaveRatio: 0.35,
    maxEvents: 200, maxLogs: 40,
  };

  const RANK_CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  function buildTileDefs() {
    const defs = [];
    for (let r = 1; r <= 9; r++) {
      defs.push({
        id: r - 1, name: RANK_CN[r - 1] + '万', faceText: RANK_CN[r - 1] + '万',
        suit: 'wan', rank: r, cost: r <= 6 ? 1 : 2, role: '穿透重炮', skillName: '重炮贯穿',
        dmg: 24 + (r - 1) * 2, rate: 0.85, range: 150, pen: 14, splash: 0,
      });
    }
    for (let r = 1; r <= 9; r++) {
      defs.push({
        id: 9 + r - 1, name: RANK_CN[r - 1] + '筒', faceText: RANK_CN[r - 1] + '筒',
        suit: 'tong', rank: r, cost: r <= 6 ? 1 : 2, role: '范围溅射', skillName: '满贯轰炸',
        dmg: 21 + (r - 1) * 1.8, rate: 0.75, range: 135, pen: 12, splash: 58,
      });
    }
    for (let r = 1; r <= 9; r++) {
      defs.push({
        id: 18 + r - 1, name: RANK_CN[r - 1] + '条', faceText: RANK_CN[r - 1] + '条',
        suit: 'tiao', rank: r, cost: r <= 6 ? 1 : 2, role: '疾速连射', skillName: '连庄疾射',
        dmg: 10 + (r - 1) * 0.8, rate: 1.85, range: 138, pen: 6, splash: 0,
      });
    }
    const fengNames = ['东风', '南风', '西风', '北风'];
    const fengFaces = ['东', '南', '西', '北'];
    for (let i = 0; i < 4; i++) {
      defs.push({
        id: 27 + i, name: fengNames[i], faceText: fengFaces[i],
        suit: 'feng', rank: i + 1, cost: 2, role: '减速破甲', skillName: '四方旋风',
        dmg: 13, rate: 1.0, range: 145, pen: 6, splash: 0,
      });
    }
    defs.push({
      id: 31, name: '红中', faceText: '中', suit: 'jian', rank: 1, cost: 3,
      role: '单体爆发', skillName: '红中暴击', dmg: 34, rate: 0.95, range: 155, pen: 10, splash: 30,
    });
    defs.push({
      id: 32, name: '发财', faceText: '发', suit: 'jian', rank: 2, cost: 3,
      role: '经济辅助', skillName: '招财进宝', dmg: 16, rate: 1.2, range: 140, pen: 6, splash: 0,
    });
    defs.push({
      id: 33, name: '白板', faceText: '白', suit: 'jian', rank: 3, cost: 3,
      role: '护墙回能', skillName: '白板护墙', dmg: 15, rate: 1.1, range: 140, pen: 8, splash: 0,
    });
    return defs;
  }
  const TILE_DEFS = buildTileDefs();
  const LAIZI_DEF = {
    id: -1, name: '癞子', faceText: '癞', suit: 'special', rank: 0, cost: 0,
    role: '合成材料', skillName: '', dmg: 0, rate: 0, range: 0, pen: 0, splash: 0,
  };
  const TILE_BY_ID = {};
  for (const d of TILE_DEFS) TILE_BY_ID[d.id] = d;
  function defOf(id) { return id >= 0 ? TILE_BY_ID[id] : LAIZI_DEF; }
  function tileIdFor(suit, rank) {
    if (suit === 'wan') return rank - 1;
    if (suit === 'tong') return 9 + rank - 1;
    if (suit === 'tiao') return 18 + rank - 1;
    return -1;
  }
  const SUIT_LABEL = { wan: '万子', tong: '筒子', tiao: '条子', feng: '风牌', jian: '箭牌', special: '特殊' };

  const RELIC_DEFS = [
    { id: 'gangBloom', name: '杠上开花', desc: '每次触发杠上开花时，战斗中额外对全场敌人造成本波胡牌基础伤害 60% 的无视护甲伤害并额外加 20 胡牌能量；非战斗阶段改为额外奖励 3 金币。' },
    { id: 'baopai', name: '宝牌', desc: '获得时随机指定一种自己已有的数字牌为宝牌（没有数字牌则指定三万）；该种牌造成的伤害额外提高 50%。' },
    { id: 'richi', name: '立直', desc: '每波战斗开始后的前 8 秒内，全队攻速提高 50%。' },
    { id: 'haidilao', name: '海底捞月', desc: '场上存活敌人数量小于等于 3 时，全队伤害提高 35%。' },
    { id: 'interestUp', name: '高息储蓄', desc: '本局利息上限由 5 提高到 8。' },
    { id: 'cheapRefresh', name: '半价刷新', desc: '刷新商店费用由 2 金降为 1 金。' },
    { id: 'yiqi', name: '一气通贯', desc: '顺子给全队的加伤每组由 8% 提高到 14%，顺子内棋子攻速加成由 15% 提高到 30%。' },
    { id: 'pengUp', name: '碰碰胡强化', desc: '碰碰胡激活时的全队伤害加成额外增加 25%（总 55%），暴击率额外增加 10%（总 25%）。' },
    { id: 'windCharge', name: '字牌充能', desc: '风牌与箭牌棋子的技能蓝量回复速度提高 35%，胡牌能量获取额外增加 20%。' },
    { id: 'bounty', name: '赏金', desc: '普通怪掉金概率由 25% 提高到 50%，且每波胜利额外获得 2 金币。' },
    { id: 'wallUp', name: '加固城墙', desc: '选择时立即恢复 25 点基地生命（不超过新上限），并使生命上限增加 25 点。' },
    { id: 'laizi', name: '癞子', desc: '选择时立即向备战席发放 2 张癞子；备战席放不下的每张折算 3 金币补发。' },
  ];
  const RELIC_BY_ID = {};
  for (const r of RELIC_DEFS) RELIC_BY_ID[r.id] = r;

  const FAN_DEFS = [
    { id: 'shunzi', name: '顺子', fan: 1, fanText: '每组 +1 番', desc: '万/筒/条同花色连续三点成一组顺子，最多计入 5 组；被顺子用到的棋子攻速 +15%（同一棋子只加一次），全队伤害每组 +8%。' },
    { id: 'pengpeng', name: '碰碰胡', fan: 3, fanText: '+3 番', desc: '上阵 4 只以上且全部 2 星以上；全队伤害 +30%、暴击率 +15%。' },
    { id: 'qingyise', name: '清一色', fan: 6, fanText: '+6 番', desc: '同花色数字牌 6 只且场上没有字牌；全队最终伤害独立乘 1.2。' },
    { id: 'hunyise', name: '混一色', fan: 3, fanText: '+3 番', desc: '同花色数字牌 4 只以上且至少 1 张字牌、无其他花色；全队最终伤害独立乘 1.25。' },
    { id: 'dayuansan', name: '大三元', fan: 4, fanText: '+4 番', desc: '红中、发财、白板各 1 只；胡牌能量获取 ×1.4，本波胜利额外 +4 金。' },
    { id: 'sifeng', name: '四风齐', fan: 3, fanText: '+3 番', desc: '东、南、西、北风各 1 只；全场敌人常驻减速 18%，全队暴击率 +15%。' },
    { id: 'yaojiu', name: '幺九', fan: 2, fanText: '+2 番', desc: '1 点或 9 点数字牌合计 4 只；对生命高于 50% 的敌人伤害 +35%。' },
  ];
  const FAN_BY_ID = {};
  for (const f of FAN_DEFS) FAN_BY_ID[f.id] = f;

  const BOSS_MODS = [
    { id: 'ironclad', name: '铁壁', desc: '全体敌人护甲乘以 1.7（向上取整）。', tip: '多用万子穿透或风牌削甲，护甲越高非穿透伤害衰减越明显。' },
    { id: 'swift', name: '疾行', desc: '全体敌人移动速度乘以 1.38。', tip: '补风牌减速或凑四风齐常驻减速，别让敌人跑完全程。' },
    { id: 'split', name: '分裂', desc: '所有非 Boss、非小蛛敌人死亡时原地分裂出 2 只小蛛（小蛛不再分裂）。', tip: '补范围溅射与筒子轰炸清小蛛，单体爆发会被杂兵拖慢。' },
    { id: 'vitality', name: '厚血', desc: '全体敌人最大生命乘以 1.45。', tip: '提升星级或凑高番胡牌爆发，靠单点伤害会打不动。' },
  ];
  const BOSS_BY_ID = {};
  for (const b of BOSS_MODS) BOSS_BY_ID[b.id] = b;

  const SHOP_ODDS = [
    { min: 1, max: 2, odds: [0.85, 0.15, 0] },
    { min: 3, max: 5, odds: [0.70, 0.28, 0.02] },
    { min: 6, max: 10, odds: [0.52, 0.40, 0.08] },
    { min: 11, max: 17, odds: [0.36, 0.48, 0.16] },
    { min: 18, max: Infinity, odds: [0.25, 0.50, 0.25] },
  ];
  function shopOddsForStage(stage) {
    for (const row of SHOP_ODDS) if (stage >= row.min && stage <= row.max) return row.odds;
    return SHOP_ODDS[SHOP_ODDS.length - 1].odds;
  }

  function maxBoardForStage(stage) {
    if (stage <= 2) return 5;
    if (stage <= 5) return 6;
    if (stage <= 10) return 7;
    if (stage <= 17) return 8;
    return 9;
  }

  const STREAK_BONUS = [0, 0, 1, 1, 2, 2, 3];
  function streakBonusFor(len) {
    if (len <= 0) return 0;
    return STREAK_BONUS[Math.min(STREAK_BONUS.length - 1, len)];
  }

  /* ---- 番型纯计算：units 为场上（board[0..maxBoard-1]）非空棋子 ---- */
  function computeFans(units, relics, params) {
    const p = params || DEFAULT_MJ_PARAMS;
    const rel = Array.isArray(relics) ? relics.slice() : (relics && typeof relics.has === 'function' ? Array.from(relics) : []);
    const has = function (id) { return rel.indexOf(id) >= 0; };
    const list = (units || []).filter(function (u) { return u && u.id >= 0; });
    const numeric = list.filter(function (u) {
      const s = defOf(u.id).suit;
      return s === 'wan' || s === 'tong' || s === 'tiao';
    });
    const zi = list.filter(function (u) {
      const s = defOf(u.id).suit;
      return s === 'feng' || s === 'jian';
    });

    // 顺子：每个花色单独收集 rank 集合
    const perSuit = { wan: [], tong: [], tiao: [] };
    for (const u of numeric) {
      const d = defOf(u.id);
      if (perSuit[d.suit].indexOf(d.rank) < 0) perSuit[d.suit].push(d.rank);
    }
    const seqs = [];
    ['wan', 'tong', 'tiao'].forEach(function (suit) {
      const ranks = perSuit[suit].slice().sort(function (a, b) { return a - b; });
      for (let r = 1; r <= 7; r++) {
        if (ranks.indexOf(r) >= 0 && ranks.indexOf(r + 1) >= 0 && ranks.indexOf(r + 2) >= 0) seqs.push({ suit: suit, r: r });
      }
    });
    const cap = Math.max(0, Math.floor(Number(p.shunziCap) || 0));
    const shunziSeq = seqs.slice(0, cap);
    const rateBonusUids = [];
    for (const seq of shunziSeq) {
      for (const u of numeric) {
        const d = defOf(u.id);
        if (d.suit === seq.suit && d.rank >= seq.r && d.rank <= seq.r + 2 && rateBonusUids.indexOf(u.uid) < 0) rateBonusUids.push(u.uid);
      }
    }
    const shunziGroups = shunziSeq.length;

    const pengpeng = list.length >= 4 && list.every(function (u) { return u.star >= 2; });
    const suitCounts = { wan: 0, tong: 0, tiao: 0 };
    for (const u of numeric) suitCounts[defOf(u.id).suit] += 1;
    const sameSuit = numeric.length > 0 && numeric.every(function (u) { return defOf(u.id).suit === defOf(numeric[0].id).suit; });
    const qingyise = numeric.length >= 6 && sameSuit && zi.length === 0;
    const hunyise = !qingyise && numeric.length >= 4 && sameSuit && zi.length >= 1;
    const hasTile = function (id) { return list.some(function (u) { return u.id === id; }); };
    const dayuansan = hasTile(31) && hasTile(32) && hasTile(33);
    const sifeng = hasTile(27) && hasTile(28) && hasTile(29) && hasTile(30);
    const yaojiu = numeric.filter(function (u) { const r = defOf(u.id).rank; return r === 1 || r === 9; }).length >= 4;

    const shunziRateBonus = has('yiqi') ? p.shunziRateBonusRelic : p.shunziRateBonus;
    const shunziDmgBonus = has('yiqi') ? p.shunziDmgBonusRelic : p.shunziDmgBonus;
    let additive = shunziGroups * shunziDmgBonus;
    if (pengpeng) additive += p.pengpengDmg + (has('pengUp') ? p.pengpengDmgRelicAdd : 0);
    let keziBonus = 0;
    for (const u of list) {
      if (u.star === 3) keziBonus += p.kezi3Bonus;
      else if (u.star === 4) keziBonus += p.kezi4Bonus;
    }
    additive += keziBonus;
    const independentMul = qingyise ? p.qingyiseMul : (hunyise ? p.hunyiseMul : 1);
    const globalDmgMul = (1 + additive) * independentMul;
    let critChance = p.critBase + (sifeng ? p.sifengCrit : 0);
    if (pengpeng) critChance += p.pengpengCrit + (has('pengUp') ? p.pengpengCritRelicAdd : 0);
    critChance = Math.min(p.critCap, critChance);
    const huEnergyMul = 1 + (dayuansan ? p.dayuansanEnergy : 0) + (has('windCharge') ? 0.2 : 0);
    const permanentSlow = sifeng ? p.sifengSlow : 0;

    const activeIds = [];
    let totalFan = p.baseFan;
    if (shunziGroups > 0) { activeIds.push('shunzi'); totalFan += shunziGroups; }
    if (pengpeng) { activeIds.push('pengpeng'); totalFan += FAN_BY_ID.pengpeng.fan; }
    if (qingyise) { activeIds.push('qingyise'); totalFan += FAN_BY_ID.qingyise.fan; }
    if (hunyise) { activeIds.push('hunyise'); totalFan += FAN_BY_ID.hunyise.fan; }
    if (dayuansan) { activeIds.push('dayuansan'); totalFan += FAN_BY_ID.dayuansan.fan; }
    if (sifeng) { activeIds.push('sifeng'); totalFan += FAN_BY_ID.sifeng.fan; }
    if (yaojiu) { activeIds.push('yaojiu'); totalFan += FAN_BY_ID.yaojiu.fan; }
    const fanNames = activeIds.map(function (id) { return FAN_BY_ID[id].name; });

    const flags = {
      shunzi: shunziGroups > 0, pengpeng: pengpeng, qingyise: qingyise, hunyise: hunyise,
      dayuansan: dayuansan, sifeng: sifeng, yaojiu: yaojiu,
    };

    const hints = buildFanHints({
      list: list, numeric: numeric, zi: zi, perSuit: perSuit, suitCounts: suitCounts,
      shunziGroups: shunziGroups, shunziCap: cap, pengpeng: pengpeng,
      qingyise: qingyise, hunyise: hunyise, dayuansan: dayuansan, sifeng: sifeng, yaojiu: yaojiu,
    });

    const progressText = {
      shunzi: '已计入 ' + shunziGroups + '/' + cap + ' 组',
      pengpeng: list.length + ' 只上阵 / 最低 ' + (list.length ? Math.min.apply(null, list.map(function (u) { return u.star; })) : 0) + ' 星',
      qingyise: '同花色数字牌 ' + (numeric.length ? suitCounts[defOf(numeric[0].id).suit] : 0) + '/6',
      hunyise: (numeric.length ? SUIT_LABEL[defOf(numeric[0].id).suit] : '无花色') + ' ' + (numeric.length ? suitCounts[defOf(numeric[0].id).suit] : 0) + '/4 · 字牌 ' + zi.length,
      dayuansan: [31, 32, 33].filter(hasTile).length + '/3 张',
      sifeng: [27, 28, 29, 30].filter(hasTile).length + '/4 张',
      yaojiu: numeric.filter(function (u) { const r = defOf(u.id).rank; return r === 1 || r === 9; }).length + '/4 只',
    };
    const fanList = FAN_DEFS.map(function (meta) {
      const active = flags[meta.id];
      return {
        id: meta.id, name: meta.name, active: active,
        fan: meta.id === 'shunzi' ? shunziGroups : (active ? meta.fan : 0),
        progressText: progressText[meta.id],
        detailText: active ? '已激活' : (hints.find(function (h) { return h.id === meta.id; }).missingText),
      };
    });

    return {
      units: list, numeric: numeric, zi: zi,
      perSuit: perSuit, suitCounts: suitCounts,
      activeIds: activeIds, totalFan: totalFan, fanNames: fanNames,
      shunziGroups: shunziGroups, shunziCap: cap,
      flags: flags,
      hints: hints,
      list: fanList,
      bonuses: {
        globalDmgMul: globalDmgMul, additive: additive, independentMul: independentMul,
        shunziDmgBonus: shunziDmgBonus, shunziRateBonus: shunziRateBonus, keziBonus: keziBonus,
        critChance: critChance, huEnergyMul: huEnergyMul, permanentSlow: permanentSlow,
        pengpengActive: pengpeng, qingyiseActive: qingyise, hunyiseActive: hunyise,
        dayuansanActive: dayuansan, sifengActive: sifeng, yaojiuActive: yaojiu,
      },
      rateBonusUids: rateBonusUids,
    };
  }

  function rankNamesTxt(suit, ranks) {
    return ranks.slice().sort(function (a, b) { return a - b; }).map(function (r) {
      return TILE_DEFS[tileIdFor(suit, r)].name;
    }).join('、');
  }

  function buildFanHints(ctx) {
    const list = ctx.list;
    const hints = [];

    // 顺子
    let shunziText;
    if (ctx.shunziGroups > 0) shunziText = '已激活';
    else {
      let best = null;
      ['wan', 'tong', 'tiao'].forEach(function (suit) {
        const ranks = ctx.perSuit[suit].slice().sort(function (a, b) { return a - b; });
        if (!ranks.length) return;
        if (!best || ranks.length > best.ranks.length) best = { suit: suit, ranks: ranks };
      });
      if (!best) shunziText = '顺子：场上还没有万/筒/条数字牌，先上阵任意连续三点的数字牌（如 一万、二万、三万）';
      else {
        let text = null;
        for (let r = 1; r <= 7 && !text; r++) {
          const miss = [r, r + 1, r + 2].filter(function (x) { return best.ranks.indexOf(x) < 0; });
          if (miss.length === 1) {
            const needName = TILE_DEFS[tileIdFor(best.suit, miss[0])].name;
            text = '顺子还差 1 张 ' + needName + '（' + SUIT_LABEL[best.suit] + '已有 ' + rankNamesTxt(best.suit, best.ranks) + '）';
          }
        }
        if (!text) {
          let pick = 1, bestNeed = 9;
          for (let r = 1; r <= 7; r++) {
            const miss = [r, r + 1, r + 2].filter(function (x) { return best.ranks.indexOf(x) < 0; });
            if (miss.length < bestNeed) { bestNeed = miss.length; pick = r; }
          }
          const miss = [pick, pick + 1, pick + 2].filter(function (x) { return best.ranks.indexOf(x) < 0; });
          text = '顺子方向：' + SUIT_LABEL[best.suit] + '已有 ' + best.ranks.length + ' 个点数（' + rankNamesTxt(best.suit, best.ranks) + '），再补 ' + rankNamesTxt(best.suit, miss) + ' 即可凑成顺子';
        }
        shunziText = text;
      }
    }
    hints.push({ id: 'shunzi', name: '顺子', active: ctx.shunziGroups > 0, fan: ctx.shunziGroups, desc: FAN_BY_ID.shunzi.desc, missingText: shunziText });

    // 碰碰胡
    let pengText;
    if (ctx.pengpeng) pengText = '已激活';
    else if (list.length < 4) pengText = '碰碰胡需要上阵 4 只棋子且全部 2 星以上，当前上阵 ' + list.length + ' 只';
    else {
      const low = list.filter(function (u) { return u.star < 2; });
      pengText = '碰碰胡：场上还有 ' + low.length + ' 只 1 星（' + low.map(function (u) { return defOf(u.id).name; }).join('、') + '），把它们各升到 2 星即激活';
    }
    hints.push({ id: 'pengpeng', name: '碰碰胡', active: ctx.pengpeng, fan: ctx.pengpeng ? FAN_BY_ID.pengpeng.fan : 0, desc: FAN_BY_ID.pengpeng.desc, missingText: pengText });

    // 清一色
    let qingText;
    if (ctx.qingyise) qingText = '已激活';
    else {
      let best = { suit: 'wan', count: 0 };
      ['wan', 'tong', 'tiao'].forEach(function (suit) { if (ctx.suitCounts[suit] > best.count) best = { suit: suit, count: ctx.suitCounts[suit] }; });
      if (!ctx.numeric.length) qingText = '清一色：还没有数字牌，先上阵万/筒/条同花色数字牌（目标 6 只）';
      else {
        let text = '清一色方向：' + SUIT_LABEL[best.suit] + '已有 ' + best.count + '/6 只';
        const extra = [];
        ['wan', 'tong', 'tiao'].forEach(function (suit) {
          if (suit !== best.suit && ctx.suitCounts[suit] > 0) extra.push(SUIT_LABEL[suit] + ' ' + ctx.suitCounts[suit] + ' 只');
        });
        if (ctx.zi.length) extra.push('字牌 ' + ctx.zi.length + ' 只');
        if (extra.length) text += '，但混入了 ' + extra.join('、') + '，建议清理其他花色或字牌';
        else if (best.count < 6) text += '，再加 ' + (6 - best.count) + ' 只同花色数字牌即可';
        qingText = text;
      }
    }
    hints.push({ id: 'qingyise', name: '清一色', active: ctx.qingyise, fan: ctx.qingyise ? FAN_BY_ID.qingyise.fan : 0, desc: FAN_BY_ID.qingyise.desc, missingText: qingText });

    // 混一色
    let hunText;
    if (ctx.hunyise) hunText = '已激活';
    else {
      let best = { suit: 'wan', count: 0 };
      ['wan', 'tong', 'tiao'].forEach(function (suit) { if (ctx.suitCounts[suit] > best.count) best = { suit: suit, count: ctx.suitCounts[suit] }; });
      if (!ctx.numeric.length) hunText = '混一色：先上阵 4 只同花色数字牌，并保留至少 1 张字牌（风牌或箭牌）';
      else {
        const parts = [];
        if (best.count < 4) parts.push(SUIT_LABEL[best.suit] + '数字牌 ' + best.count + '/4 只，还差 ' + (4 - best.count) + ' 只');
        else parts.push(SUIT_LABEL[best.suit] + '数字牌 ' + best.count + ' 只已够');
        if (!ctx.zi.length) parts.push('还差 1 张字牌（风牌或箭牌）');
        const otherSuit = ['wan', 'tong', 'tiao'].some(function (suit) { return suit !== best.suit && ctx.suitCounts[suit] > 0; });
        if (otherSuit) parts.push('不要混入其他花色数字牌');
        hunText = '混一色：' + parts.join('；');
      }
    }
    hints.push({ id: 'hunyise', name: '混一色', active: ctx.hunyise, fan: ctx.hunyise ? FAN_BY_ID.hunyise.fan : 0, desc: FAN_BY_ID.hunyise.desc, missingText: hunText });

    // 大三元
    const norOwned = [31, 32, 33].filter(function (id) { return list.some(function (u) { return u.id === id; }); });
    const norMissing = [31, 32, 33].filter(function (id) { return !list.some(function (u) { return u.id === id; }); });
    let dayText;
    if (ctx.dayuansan) dayText = '已激活';
    else if (!norOwned.length) dayText = '大三元：红中、发财、白板都还没上阵，需要三种各 1 只';
    else dayText = '大三元：已齐 ' + norOwned.map(function (id) { return TILE_DEFS[id].name; }).join('、') + '，还差 ' + norMissing.map(function (id) { return TILE_DEFS[id].name; }).join('、');
    hints.push({ id: 'dayuansan', name: '大三元', active: ctx.dayuansan, fan: ctx.dayuansan ? FAN_BY_ID.dayuansan.fan : 0, desc: FAN_BY_ID.dayuansan.desc, missingText: dayText });

    // 四风齐
    const fengOwned = [27, 28, 29, 30].filter(function (id) { return list.some(function (u) { return u.id === id; }); });
    const fengMissing = [27, 28, 29, 30].filter(function (id) { return !list.some(function (u) { return u.id === id; }); });
    let fengText;
    if (ctx.sifeng) fengText = '已激活';
    else if (!fengOwned.length) fengText = '四风齐：东风、南风、西风、北风都还没上阵，需要四种各 1 只';
    else fengText = '四风齐：已齐 ' + fengOwned.map(function (id) { return TILE_DEFS[id].faceText; }).join('、') + '，还差 ' + fengMissing.map(function (id) { return TILE_DEFS[id].faceText; }).join('、');
    hints.push({ id: 'sifeng', name: '四风齐', active: ctx.sifeng, fan: ctx.sifeng ? FAN_BY_ID.sifeng.fan : 0, desc: FAN_BY_ID.sifeng.desc, missingText: fengText });

    // 幺九
    const yaoCount = ctx.numeric.filter(function (u) { const r = defOf(u.id).rank; return r === 1 || r === 9; }).length;
    let yaoText;
    if (ctx.yaojiu) yaoText = '已激活';
    else yaoText = '幺九：一万/九万/一筒/九筒/一条/九条 合计 ' + yaoCount + '/4 只，还差 ' + (4 - yaoCount) + ' 只';
    hints.push({ id: 'yaojiu', name: '幺九', active: ctx.yaojiu, fan: ctx.yaojiu ? FAN_BY_ID.yaojiu.fan : 0, desc: FAN_BY_ID.yaojiu.desc, missingText: yaoText });

    return hints;
  }

  function cloneJson(v) { return JSON.parse(JSON.stringify(v)); }

  const LEVEL_UP_DEFS = [
    { id: 'dmg', name: '全队伤害强化', desc: '全队所有伤害提高 6%' },
    { id: 'rate', name: '全队攻速强化', desc: '全队攻击速度提高 5%' },
    { id: 'range', name: '射程强化', desc: '全队攻击射程扩大 8%' },
    { id: 'crit', name: '暴击率强化', desc: '全队暴击概率提高 4%' },
    { id: 'huDmg', name: '胡牌威力强化', desc: '胡牌爆发伤害提高 12%' },
    { id: 'huGain', name: '能量充盈', desc: '胡牌能量获取速度提高 8%' },
    { id: 'suitWan', name: '万子专精', desc: '所有万子牌伤害与技能伤害提高 15%' },
    { id: 'suitTong', name: '筒子专精', desc: '所有筒子牌伤害与技能伤害提高 15%' },
    { id: 'suitTiao', name: '条子专精', desc: '所有条子牌伤害与技能伤害提高 15%' },
    { id: 'suitZi', name: '字牌专精', desc: '所有风牌与箭牌（中发白）伤害提高 15%' },
    { id: 'life', name: '城防加固', desc: '基地生命上限增加 8 点，并立即回复 12 点生命' },
    { id: 'gold', name: '金币补给', desc: '立即获得 10 金币' },
    { id: 'refresh', name: '免费刷新券', desc: '获得 2 张免费刷新商店券（刷新商店时优先用券不扣金）' },
    { id: 'ticket', name: '升星摸牌', desc: '从牌池随机摸 1 张麻将牌发放（可触发自动合成，手牌满则退回并补 5 金）' },
  ];
  const LEVEL_BY_ID = Object.create(null);
  for (const d of LEVEL_UP_DEFS) LEVEL_BY_ID[d.id] = d;

  const EVOLUTION_DEFS = [
    {
      id: 'evoShunzi', name: '顺子进化',
      reqText: '激活顺子番型，且棋盘上有 2 星及以上的数字牌棋子',
      effectText: '万/筒/条棋子普攻额外射出最多 2 枚副弹，每枚造成 50% 普攻伤害',
    },
    {
      id: 'evoKezi', name: '刻子进化',
      reqText: '棋盘上有 1 只 3 星（刻子）或以上的棋子',
      effectText: '普攻 35% 概率触发刻子重击，轰炸目标周围最多 3 个敌人',
    },
    {
      id: 'evoSanyuan', name: '大三元进化',
      reqText: '激活大三元番型（红中、发财、白板同时上阵）',
      effectText: '每次胡牌追加 3 道金雷，劈向当前血量最高的 3 个敌人',
    },
    {
      id: 'evoFeng', name: '四风进化',
      reqText: '激活四风齐番型（东、南、西、北风同时上阵）',
      effectText: '全场敌人额外减速 15%，风牌放技能给全体友军回蓝',
    },
    {
      id: 'evoFa', name: '发财进化',
      reqText: '发财棋子上阵且达到 2 星（对子）或以上',
      effectText: '发财普攻每 3 次掉 1 金，招财技能每波产金上限翻倍为 24 金',
    },
    {
      id: 'evoHu', name: '满贯进化',
      reqText: '本局累计胡牌达到 3 次',
      effectText: '每次胡牌后追加一轮满贯余波，冲击场上剩余敌人',
    },
  ];
  const EVO_BY_ID = Object.create(null);
  for (const d of EVOLUTION_DEFS) EVO_BY_ID[d.id] = d;

  class MahjongGame {
    constructor(opts) {
      opts = opts || {};
      this.p = Object.assign({}, DEFAULT_MJ_PARAMS, opts.params || {});
      this.seed = opts.seed === undefined ? 1 : (Number(opts.seed) >>> 0);
      this.rngState = C.hashSeed(this.seed, 0x6D4A) >>> 0;
      this._reset();
    }

    /* ================= 基础 ================= */

    _rand() {
      let a = this.rngState >>> 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      this.rngState = a >>> 0;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    _reset() {
      const p = this.p;
      this.phase = 'prep';
      this.outcome = null;
      this.cleared = false;
      this.endlessStarted = false;
      this.stage = 1;
      this.maxBoard = maxBoardForStage(1);
      this.nextUid = 1;
      this.nextEnemyUid = 1;
      this.poolLeft = new Array(34).fill(4);
      this.shop = new Array(SHOP_SIZE).fill(null);
      this.board = new Array(BOARD_SIZE).fill(null);
      this.bench = new Array(BENCH_SIZE).fill(null);
      this.gold = p.initialGold;
      this.life = p.initialLife;
      this.maxLife = p.maxLife;
      this.winStreak = 0;
      this.loseStreak = 0;
      this.shopLocked = false;
      this.autoMerge = true;
      this.autoHu = true;
      this.huGauge = 0;
      this.relics = [];
      this.baopaiTileId = null;
      this.pendingRelicChoices = [];
      this.bossMod = null;
      this.spawnPlan = [];
      this.spawnIdx = 0;
      this.enemies = [];
      this.waveTime = 0;
      this.waveLeaked = 0;
      this.waveLifeLost = 0;
      this.waveKillGold = 0;
      this.faGoldThisWave = 0;
      this.baiHealThisWave = 0;
      this.faBuffUntil = 0;
      this.lastWaveResult = null;
      this.level = 1;
      this.xp = 0;
      this.levelPicks = {};
      this.levelChoices = null;
      this.pendingLevelUps = 0;
      this.autoLevelUp = p.autoLevelUp !== false;
      this.refreshTokens = 0;
      this.evolutions = [];
      this._evoAcc = 0;
      this.result = null;
      this.stats = {
        kills: 0, leaks: 0, huCount: 0, totalHuDamage: 0, maxHuTotalDamage: 0,
        maxFan: 0, maxFanNames: [], goldEarned: 0, maxStarSeen: 0, gameTimeSec: 0,
      };
      this.events = [];
      this.logs = [];
      this._stepAcc = 0;
      this._frame = [];
      this._fansCache = null;
      this._chainCasts = null;
      this._castDepth = 0;
      this._refillShop();
      this._rollRelicChoices();
    }

    _emit(type, data) {
      const ev = Object.assign({ type: type, stage: this.stage, t: this.waveTime }, data || {});
      this.events.push(ev);
      while (this.events.length > this.p.maxEvents) this.events.shift();
    }

    _log(msg) {
      this.logs.push({ t: this.waveTime, msg: msg });
      while (this.logs.length > this.p.maxLogs) this.logs.shift();
    }

    _canPrep() { return this.phase === 'prep' || this.phase === 'waveClear'; }
    _relicHas(id) { return this.relics.indexOf(id) >= 0; }
    getInterestCap() { return this._relicHas('interestUp') ? this.p.interestCapRelic : this.p.interestCap; }
    getRefreshCost() { return this._relicHas('cheapRefresh') ? this.p.shopRefreshCostRelic : this.p.shopRefreshCost; }
    _huDmgBonus() {
      const lp = this.p.vsEnabled && this.levelPicks ? (this.levelPicks.huDmg || 0) * this.p.vsHuDmgPerStack : 0;
      return this.p.huDmgBonus + lp;
    }
    _hasEvo(id) { return this.evolutions.indexOf(id) >= 0; }
    _suitLvMul(def) {
      if (!this.p.vsEnabled || !this.levelPicks) return 1;
      const s = def.suit;
      let n = 0;
      if (s === 'wan') n = this.levelPicks.suitWan || 0;
      else if (s === 'tong') n = this.levelPicks.suitTong || 0;
      else if (s === 'tiao') n = this.levelPicks.suitTiao || 0;
      else n = this.levelPicks.suitZi || 0;
      return n > 0 ? (1 + n * this.p.vsSuitDmgPerStack) : 1;
    }
    _bossModView() {
      if (!this.bossMod) return null;
      const meta = BOSS_BY_ID[this.bossMod];
      return meta ? { id: meta.id, name: meta.name, desc: meta.desc } : null;
    }
    _bossModTip() {
      if (!this.bossMod) return '';
      const meta = BOSS_BY_ID[this.bossMod];
      return meta ? meta.tip : '';
    }
    _relicView(id) {
      const meta = RELIC_BY_ID[id];
      if (!meta) return { id: id, name: String(id), desc: '' };
      if (id === 'baopai') {
        const tile = this.baopaiTileId === null ? TILE_DEFS[2] : TILE_DEFS[this.baopaiTileId];
        return {
          id: id, name: meta.name,
          desc: '宝牌为「' + tile.name + '」：所有「' + tile.name + '」棋子造成的伤害额外提高 50%。',
        };
      }
      return { id: meta.id, name: meta.name, desc: meta.desc };
    }

    /* ================= 牌池与商店 ================= */

    _pickPoolTile(pred) {
      let total = 0;
      for (let id = 0; id < 34; id++) if (this.poolLeft[id] > 0 && (!pred || pred(id))) total += this.poolLeft[id];
      if (total <= 0) return -1;
      let roll = this._rand() * total;
      let last = -1;
      for (let id = 0; id < 34; id++) {
        if (this.poolLeft[id] <= 0 || (pred && !pred(id))) continue;
        last = id;
        if (roll < this.poolLeft[id]) return id;
        roll -= this.poolLeft[id];
      }
      return last;
    }

    _drawShopSlot() {
      const odds = shopOddsForStage(this.stage);
      const r = this._rand();
      let tier = 1;
      if (r >= odds[0] + odds[1]) tier = 3;
      else if (r >= odds[0]) tier = 2;
      const tiers = [tier, 1, 2, 3].filter(function (v, i, arr) { return arr.indexOf(v) === i; });
      for (const t of tiers) {
        const id = this._pickPoolTile(function (tid) { return TILE_BY_ID[tid].cost === t; });
        if (id >= 0) {
          this.poolLeft[id] -= 1;
          return { id: id };
        }
      }
      return null;
    }

    _returnShopToPool() {
      for (let i = 0; i < this.shop.length; i++) {
        const item = this.shop[i];
        if (item) {
          this.poolLeft[item.id] += 1;
          this.shop[i] = null;
        }
      }
    }

    _refillShop() {
      this._returnShopToPool();
      for (let i = 0; i < this.shop.length; i++) this.shop[i] = this._drawShopSlot();
    }

    refreshShop() {
      if (!this._canPrep()) return { ok: false, reason: '战斗阶段不能刷新商店' };
      if (this.refreshTokens > 0) {
        this.refreshTokens -= 1;
        this._refillShop();
        this._emit('refresh', { cost: 0, token: true });
        return { ok: true, cost: 0, usedToken: true };
      }
      const cost = this.getRefreshCost();
      if (this.gold < cost) return { ok: false, reason: '金币不足' };
      this.gold -= cost;
      this._refillShop();
      this._emit('refresh', { cost: cost });
      return { ok: true, cost: cost };
    }

    toggleShopLock() {
      this.shopLocked = !this.shopLocked;
      this._emit('shopLock', { shopLocked: this.shopLocked });
      return { ok: true, shopLocked: this.shopLocked };
    }

    /* ================= 棋子 ================= */

    _makeUnit(id, star) {
      const s = Math.max(1, Math.min(4, Number(star) || 1));
      const unit = { uid: this.nextUid, id: id, star: s, tiles: s, mana: 0, atkCd: 0, hitCount: 0 };
      this.nextUid += 1;
      if (s > this.stats.maxStarSeen) this.stats.maxStarSeen = s;
      this._fansCache = null;
      return unit;
    }

    _boardCount() {
      let n = 0;
      for (let i = 0; i < this.board.length; i++) if (this.board[i]) n += 1;
      return n;
    }

    _benchFirstEmpty() {
      for (let i = 0; i < this.bench.length; i++) if (!this.bench[i]) return i;
      return -1;
    }

    _boardUnits() {
      const arr = [];
      const lim = Math.min(this.maxBoard, this.board.length);
      for (let i = 0; i < lim; i++) if (this.board[i]) arr.push(this.board[i]);
      return arr;
    }

    _fans() {
      if (!this._fansCache) {
        const base = computeFans(this._boardUnits(), this.relics, this.p);
        if (this.p.vsEnabled && this.levelPicks) {
          const lp = this.levelPicks;
          const b = Object.assign({}, base.bonuses);
          if (lp.dmg) b.globalDmgMul = (b.globalDmgMul || 1) * (1 + lp.dmg * this.p.vsDmgPerStack);
          if (lp.crit) b.critChance = Math.min(this.p.critCap, (b.critChance || 0) + lp.crit * this.p.vsCritPerStack);
          this._fansCache = Object.assign({}, base, { bonuses: b });
        } else {
          this._fansCache = base;
        }
      }
      return this._fansCache;
    }

    _expNeeded() { return Math.round(this.p.levelExpBase + this.p.levelExpStep * Math.max(0, this.level - 1)); }

    _rollLevelChoices() {
      const pool = LEVEL_UP_DEFS.slice();
      const out = [];
      while (out.length < 3 && pool.length) {
        const i = Math.floor(this._rand() * pool.length);
        out.push(pool.splice(i, 1)[0]);
      }
      const p = this.p;
      return out.map(function (d) {
        let desc = d.desc;
        if (d.id === 'life') desc = '基地生命上限增加 ' + p.vsLifeMaxAdd + ' 点，并立即回复 ' + p.vsLifeHeal + ' 点生命';
        else if (d.id === 'ticket') desc = p.vsTicketStar >= 2 ? ('从牌池抽 1 张 ' + p.vsTicketStar + ' 星麻将牌发放（可触发自动合成，手牌满则退回并补 5 金）') : '从牌池随机摸 1 张麻将牌发放（可触发自动合成，手牌满则退回并补 5 金）';
        else if (d.id === 'dmg') desc = '全队所有伤害提高 ' + Math.round(p.vsDmgPerStack * 100) + '%';
        else if (d.id === 'rate') desc = '全队攻击速度提高 ' + Math.round(p.vsRatePerStack * 100) + '%';
        else if (d.id === 'range') desc = '全队攻击射程扩大 ' + Math.round(p.vsRangePerStack * 100) + '%';
        else if (d.id === 'crit') desc = '全队暴击概率提高 ' + Math.round(p.vsCritPerStack * 100) + '%';
        else if (d.id === 'huDmg') desc = '胡牌爆发伤害提高 ' + Math.round(p.vsHuDmgPerStack * 100) + '%';
        else if (d.id === 'huGain') desc = '胡牌能量获取速度提高 ' + Math.round(p.vsHuGainPerStack * 100) + '%';
        else if (d.id === 'suitWan' || d.id === 'suitTong' || d.id === 'suitTiao') desc = (d.id === 'suitWan' ? '所有万子牌' : d.id === 'suitTong' ? '所有筒子牌' : '所有条子牌') + '伤害与技能伤害提高 ' + Math.round(p.vsSuitDmgPerStack * 100) + '%';
        else if (d.id === 'suitZi') desc = '所有风牌与箭牌（中发白）伤害提高 ' + Math.round(p.vsSuitDmgPerStack * 100) + '%';
        return { id: d.id, name: d.name, desc: desc };
      });
    }

    _autoScoreChoice(id) {
      switch (id) {
        case 'life': return this.life < this.maxLife * 0.45 ? 100 : 10;
        case 'dmg': return 62;
        case 'huDmg': return 50;
        case 'rate': return 54;
        case 'ticket': return (this.p.vsTicketStar || 1) >= 2 ? 42 : 22;
        case 'crit': return 40;
        case 'huGain': return 30;
        case 'range': return 35;
        case 'refresh': return 18;
        case 'gold': return this.gold < 12 ? 30 : 14;
        case 'suitWan':
        case 'suitTong':
        case 'suitTiao':
        case 'suitZi': {
          const map = { suitWan: ['wan'], suitTong: ['tong'], suitTiao: ['tiao'], suitZi: ['feng', 'jian'] };
          const suits = map[id];
          let n = 0;
          for (const u of this._boardUnits()) { if (suits.indexOf(defOf(u.id).suit) >= 0) n += 1; }
          return n > 0 ? (20 + n * 12) : 8;
        }
        default: return 10;
      }
    }

    _grantXp(amount) {
      if (!this.p.vsEnabled || this.phase !== 'battle' || !(amount > 0)) return;
      const lvMax = this.p.levelMax || 1000;
      if (this.level >= lvMax) return;
      const fanBonus = this.p.xpFanScale ? (1 + this.p.xpFanScale * Math.max(0, this._fans().totalFan - this.p.baseFan)) : 1;
      amount = amount * fanBonus;
      this.xp += amount;
      this._emit('xp', { amount: amount });
      let guard = 0;
      while (this.xp >= this._expNeeded() && guard < 50 && this.phase === 'battle' && this.level < lvMax) {
        this.xp -= this._expNeeded();
        this.level += 1;
        guard += 1;
        this._fansCache = null;
        if (this.autoLevelUp) {
          const choices = this._rollLevelChoices();
          let best = choices[0];
          let bestScore = -1;
          for (const c of choices) {
            const sc = this._autoScoreChoice(c.id);
            if (sc > bestScore) { bestScore = sc; best = c; }
          }
          this._applyLevelUp(best.id);
          this._emit('levelUp', { level: this.level, auto: true, picked: best.id, pickedName: best.name, choices: choices });
          this._log('升到 ' + this.level + ' 级：自动选择「' + best.name + '」');
        } else {
          this.pendingLevelUps += 1;
          if (!this.levelChoices) {
            this.levelChoices = this._rollLevelChoices();
            this._emit('levelUp', { level: this.level, auto: false, choices: this.levelChoices });
          }
        }
      }
    }

    _applyLevelUp(id) {
      const p = this.p;
      this.levelPicks[id] = (this.levelPicks[id] || 0) + 1;
      this._fansCache = null;
      if (id === 'life') {
        this.maxLife += p.vsLifeMaxAdd;
        this.life = Math.min(this.maxLife, this.life + p.vsLifeHeal);
      } else if (id === 'gold') {
        this._gainGold(p.vsGoldGrant, 'levelUp');
      } else if (id === 'refresh') {
        this.refreshTokens += p.vsRefreshTokens;
      } else if (id === 'ticket') {
        this._grantTicketTile();
      }
    }

    _grantTicketTile() {
      const star = Math.max(1, Math.min(3, Math.round(this.p.vsTicketStar || 1)));
      const candidates = [];
      let total = 0;
      for (let id = 0; id < 34; id++) {
        if (this.poolLeft[id] >= star) { candidates.push(id); total += this.poolLeft[id]; }
      }
      if (!candidates.length) {
        this.gold += 6;
        this.stats.goldEarned += 6;
        return;
      }
      let r = this._rand() * total;
      let chosen = candidates[candidates.length - 1];
      for (const id of candidates) { r -= this.poolLeft[id]; if (r < 0) { chosen = id; break; } }
      this.poolLeft[chosen] -= star;
      const unit = this._makeUnit(chosen, star);
      if (this.autoMerge) {
        let target = null;
        const groups = [this.board, this.bench];
        for (const arr of groups) {
          for (const u of arr) {
            if (u && u.id === chosen && u.star + star <= 4) {
              if (!target || u.star > target.star) target = u;
            }
          }
        }
        if (target) {
          target.tiles += unit.tiles;
          target.star = target.tiles;
          this._fansCache = null;
          this._emit('merge', { uid: target.uid, star: target.star, id: target.id });
          if (target.star === 4) this._gangBloom(target);
          return;
        }
      }
      const slot = this.bench.indexOf(null);
      if (slot >= 0) {
        this.bench[slot] = unit;
        this._emit('unit', { action: 'ticket', id: chosen, star: star });
        return;
      }
      this.poolLeft[chosen] += star;
      this.gold += 5;
      this.stats.goldEarned += 5;
    }

    chooseLevelUp(index) {
      if (!this.p.vsEnabled) return { ok: false, reason: '升级强化玩法未开启' };
      if (this.autoLevelUp) return { ok: false, reason: '当前为自动选强化模式' };
      if (this.phase === 'gameover') return { ok: false, reason: '本局已结束' };
      if (!this.levelChoices || index < 0 || index >= this.levelChoices.length) return { ok: false, reason: '当前没有可选项' };
      const picked = this.levelChoices[index];
      this._applyLevelUp(picked.id);
      this.pendingLevelUps = Math.max(0, this.pendingLevelUps - 1);
      if (this.pendingLevelUps > 0) {
        this.levelChoices = this._rollLevelChoices();
      } else {
        this.levelChoices = null;
      }
      this._emit('levelPicked', { id: picked.id, name: picked.name, level: this.level });
      return { ok: true, id: picked.id, remaining: this.pendingLevelUps };
    }

    toggleAutoLevelUp() {
      if (!this.p.vsEnabled) return { ok: false, reason: '升级强化玩法未开启' };
      this.autoLevelUp = !this.autoLevelUp;
      if (this.autoLevelUp && this.pendingLevelUps > 0) {
        while (this.pendingLevelUps > 0 && this.phase !== 'gameover') {
          this.pendingLevelUps -= 1;
          const choices = this.levelChoices || this._rollLevelChoices();
          let best = choices[0], bestScore = -1;
          for (const c of choices) {
            const sc = this._autoScoreChoice(c.id);
            if (sc > bestScore) { bestScore = sc; best = c; }
          }
          this._applyLevelUp(best.id);
          this._emit('levelUp', { level: this.level, auto: true, picked: best.id, pickedName: best.name });
          this.levelChoices = null;
        }
        this.pendingLevelUps = 0;
        this.levelChoices = null;
      }
      return { ok: true, autoLevelUp: this.autoLevelUp };
    }

    _evoStatusView() {
      const fans = this._fans();
      const bu = this._boardUnits();
      const numeric = bu.filter(function (u) { const s = defOf(u.id).suit; return s === 'wan' || s === 'tong' || s === 'tiao'; });
      let maxStar = 0;
      for (const u of bu) if (u.star > maxStar) maxStar = u.star;
      const hasStar2Num = numeric.some(function (u) { return u.star >= 2; });
      const fa = bu.find(function (u) { return u.id === 32; });
      const prog = {
        evoShunzi: '顺子：' + (fans.flags.shunzi ? '已激活' : '未激活') + ' · 2 星数字牌：' + (hasStar2Num ? '已有' : '缺'),
        evoKezi: '最高棋子星级 ' + maxStar + ' / 3 星',
        evoSanyuan: '大三元进度：' + [31, 32, 33].filter(function (id) { return bu.some(function (u) { return u.id === id; }); }).length + ' / 3 张',
        evoFeng: '四风进度：' + [27, 28, 29, 30].filter(function (id) { return bu.some(function (u) { return u.id === id; }); }).length + ' / 4 张',
        evoFa: fa ? ('发财已上阵 · 当前 ' + fa.star + '/2 星') : '发财未上阵（0/1）',
        evoHu: '已胡牌 ' + this.stats.huCount + ' / 3 次',
      };
      return EVOLUTION_DEFS.map(function (d) {
        const unlocked = this._hasEvo(d.id);
        return {
          id: d.id, name: d.name, reqText: d.reqText, effectText: d.effectText,
          unlocked: unlocked, progressText: unlocked ? '已进化' : (prog[d.id] || ''),
        };
      }, this);
    }

    checkEvolutions() {
      const newly = [];
      if (!this.p.vsEnabled) return newly;
      const fans = this._fans();
      const bu = this._boardUnits();
      const isNumeric = function (u) { const s = defOf(u.id).suit; return s === 'wan' || s === 'tong' || s === 'tiao'; };
      const conds = {
        evoShunzi: !!fans.flags.shunzi && bu.some(function (u) { return isNumeric(u) && u.star >= 2; }),
        evoKezi: bu.some(function (u) { return u.star >= 3; }),
        evoSanyuan: !!fans.flags.dayuansan,
        evoFeng: !!fans.flags.sifeng,
        evoFa: bu.some(function (u) { return u.id === 32 && u.star >= 2; }),
        evoHu: this.stats.huCount >= 3,
      };
      for (const d of EVOLUTION_DEFS) {
        if (!this._hasEvo(d.id) && conds[d.id]) {
          this.evolutions.push(d.id);
          newly.push({ id: d.id, name: d.name });
          this._emit('evolve', { id: d.id, name: d.name });
          this._log('进化觉醒：' + d.name);
        }
      }
      if (newly.length) this._fansCache = null;
      return newly;
    }

    _findUnit(uid) {
      for (let i = 0; i < this.board.length; i++) if (this.board[i] && this.board[i].uid === uid) return { u: this.board[i], where: 'board', index: i };
      for (let i = 0; i < this.bench.length; i++) if (this.bench[i] && this.bench[i].uid === uid) return { u: this.bench[i], where: 'bench', index: i };
      return null;
    }

    _findMergeTarget(id) {
      let best = null;
      for (let i = 0; i < this.board.length; i++) {
        const u = this.board[i];
        if (u && u.id === id && u.star < 4 && (!best || u.star > best.u.star)) best = { u: u, where: 'board', index: i };
      }
      for (let i = 0; i < this.bench.length; i++) {
        const u = this.bench[i];
        if (u && u.id === id && u.star < 4 && (!best || u.star > best.u.star)) best = { u: u, where: 'bench', index: i };
      }
      return best;
    }

    buyShop(slotIdx) {
      if (!this._canPrep()) return { ok: false, reason: '战斗阶段不能买卖棋子' };
      const idx = Number(slotIdx);
      if (!Number.isInteger(idx) || idx < 0 || idx >= this.shop.length) return { ok: false, reason: '商店格无效' };
      const item = this.shop[idx];
      if (!item) return { ok: false, reason: '该格已空' };
      const def = defOf(item.id);
      if (this.gold < def.cost) return { ok: false, reason: '金币不足' };
      const merge = this.autoMerge ? this._findMergeTarget(item.id) : null;
      if (merge) {
        this.gold -= def.cost;
        this.shop[idx] = null;
        merge.u.tiles += 1;
        merge.u.star = merge.u.tiles;
        this._fansCache = null;
        this._emit('buy', { id: item.id, slot: idx, merged: true, uid: merge.u.uid });
        this._onStarUp(merge.u);
        return { ok: true, merged: true, uid: merge.u.uid, cost: def.cost };
      }
      const spot = this._benchFirstEmpty();
      if (spot < 0) return { ok: false, reason: '手牌已满' };
      this.gold -= def.cost;
      this.shop[idx] = null;
      const unit = this._makeUnit(item.id, 1);
      this.bench[spot] = unit;
      this._emit('buy', { id: item.id, slot: idx, merged: false, uid: unit.uid });
      return { ok: true, merged: false, uid: unit.uid, cost: def.cost };
    }

    sellUnit(uid) {
      if (!this._canPrep()) return { ok: false, reason: '战斗阶段不能买卖棋子' };
      const found = this._findUnit(uid);
      if (!found) return { ok: false, reason: '找不到棋子' };
      const u = found.u;
      const def = defOf(u.id);
      let refund = 0;
      if (u.id >= 0) {
        refund = def.cost * u.star;
        this.poolLeft[u.id] = Math.min(4, this.poolLeft[u.id] + u.star);
      }
      this.gold += refund;
      if (found.where === 'board') this.board[found.index] = null;
      else this.bench[found.index] = null;
      this._fansCache = null;
      this._emit('sell', { uid: u.uid, id: u.id, refund: refund });
      return { ok: true, refund: refund };
    }

    placeUnit(uid, target) {
      if (!this._canPrep()) return { ok: false, reason: '战斗阶段不能买卖棋子' };
      if (!target || (target.type !== 'board' && target.type !== 'bench')) return { ok: false, reason: '目标格无效' };
      const isBoardTarget = target.type === 'board';
      const idx = Number(target.index);
      const cap = isBoardTarget ? this.board.length : this.bench.length;
      if (!Number.isInteger(idx) || idx < 0 || idx >= cap) return { ok: false, reason: '目标格无效' };
      const src = this._findUnit(uid);
      if (!src) return { ok: false, reason: '找不到棋子' };
      if (isBoardTarget && idx >= this.maxBoard) return { ok: false, reason: '该格位未解锁' };
      const dstArr = isBoardTarget ? this.board : this.bench;
      const dst = dstArr[idx];
      const srcArr = src.where === 'board' ? this.board : this.bench;
      if (dst && dst === src.u) return { ok: true, moved: false, sameCell: true };

      // 癞子作为来源：只能待在备战席
      if (src.u.id === -1) {
        if (isBoardTarget) return { ok: false, reason: '癞子只能放在备战席' };
        if (dst && dst.id === -1) {
          dstArr[idx] = src.u;
          srcArr[src.index] = dst;
          return { ok: true, moved: true, swapped: true };
        }
        if (dst) {
          if (dst.star >= 4) return { ok: false, reason: '目标棋子已满 4 星' };
          dst.tiles += 1;
          dst.star = dst.tiles;
          srcArr[src.index] = null;
          this._fansCache = null;
          this._onStarUp(dst);
          return { ok: true, merged: true, uid: dst.uid };
        }
        dstArr[idx] = src.u;
        srcArr[src.index] = null;
        return { ok: true, moved: true };
      }

      // 目标是癞子：癞子被消耗，来源棋子升星，癞子格清空
      if (dst && dst.id === -1) {
        if (src.u.star >= 4) return { ok: false, reason: '该棋子已是 4 星' };
        const unit = src.u;
        unit.tiles += 1;
        unit.star = unit.tiles;
        dstArr[idx] = null;
        this._fansCache = null;
        this._onStarUp(unit);
        return { ok: true, merged: true, uid: unit.uid };
      }

      if (!dst) {
        // 目标为空
        if (isBoardTarget && src.where === 'bench') {
          if (this._boardCount() >= this.maxBoard) return { ok: false, reason: '上阵人数已满' };
        }
        dstArr[idx] = src.u;
        srcArr[src.index] = null;
        return { ok: true, moved: true };
      }

      if (src.u.id === dst.id && src.u.tiles + dst.tiles <= 4) {
        dst.tiles += src.u.tiles;
        dst.star = dst.tiles;
        dst.mana = Math.max(dst.mana, src.u.mana);
        srcArr[src.index] = null;
        this._fansCache = null;
        this._emit('merge', { uid: dst.uid, star: dst.star });
        this._onStarUp(dst);
        return { ok: true, merged: true, uid: dst.uid };
      }

      // 交换位置
      dstArr[idx] = src.u;
      srcArr[src.index] = dst;
      return { ok: true, moved: true, swapped: true };
    }

    _onStarUp(unit) {
      if (unit.star > this.stats.maxStarSeen) this.stats.maxStarSeen = unit.star;
      if (unit.star !== 4) return;
      this._gangBloom(unit);
    }

    _gangBloom(unit) {
      const p = this.p;
      // 免费牌或补偿金币
      const spot = this._benchFirstEmpty();
      let gotFree = -1;
      if (spot >= 0) {
        gotFree = this._pickPoolTile(null);
        if (gotFree >= 0) {
          this.poolLeft[gotFree] -= 1;
          this.bench[spot] = this._makeUnit(gotFree, 1);
          this._emit('gangFree', { id: gotFree });
        }
      }
      if (gotFree < 0) {
        this.gold += p.gangFreeTileGold;
        this._emit('gangGold', { gold: p.gangFreeTileGold });
      }
      this.huGauge = Math.min(p.huGaugeMax, this.huGauge + p.gangEnergy);
      const blast = p.gangBlastBase * (1 + 0.15 * (this.stage - 1));
      const inBattle = this.phase === 'battle';
      if (inBattle) {
        const targets = this.enemies.filter(function (e) { return !e.dead; });
        for (const e of targets) this._dealDamage(e, blast, unit, { ignoreArmor: true, noYaojiu: true });
      }
      if (this._relicHas('gangBloom')) {
        if (inBattle) {
          const extra = Math.round(p.huBaseDamage * (1 + 0.1 * (this.stage - 1)) * p.gangBloomDmgRatio);
          const more = this.enemies.filter(function (e) { return !e.dead; });
          for (const e of more) this._dealDamage(e, extra, unit, { ignoreArmor: true, noYaojiu: true });
          this.huGauge = Math.min(p.huGaugeMax, this.huGauge + p.gangBloomEnergy);
        } else {
          this.gold += p.gangBloomGold;
        }
      }
      this.stats.maxStarSeen = 4;
      this._emit('gang', { uid: unit ? unit.uid : 0, id: unit ? unit.id : -1, star: 4, blast: Math.round(blast) });
      this._log('杠上开花：' + (unit ? defOf(unit.id).name : '') + ' 升到 4 星');
    }

    toggleAutoMerge() {
      this.autoMerge = !this.autoMerge;
      return { ok: true, autoMerge: this.autoMerge };
    }

    toggleAutoHu() {
      this.autoHu = !this.autoHu;
      return { ok: true, autoHu: this.autoHu };
    }

    /* ================= 遗物 ================= */

    _rollRelicChoices() {
      const owned = this.relics.slice();
      const pool = RELIC_DEFS.map(function (r) { return r.id; }).filter(function (id) { return owned.indexOf(id) < 0; });
      if (!pool.length) { this.pendingRelicChoices = []; return; }
      const arr = pool.slice();
      const picks = [];
      const n = Math.min(3, arr.length);
      for (let i = 0; i < n; i++) {
        const k = Math.min(arr.length - 1, Math.floor(this._rand() * arr.length));
        picks.push(arr.splice(k, 1)[0]);
      }
      this.pendingRelicChoices = picks;
    }

    _applyRelic(id) {
      const p = this.p;
      if (id === 'baopai') {
        const digital = [];
        for (let i = 0; i < this.board.length; i++) {
          const u = this.board[i];
          if (u && u.id >= 0 && u.id <= 26 && digital.indexOf(u.id) < 0) digital.push(u.id);
        }
        for (let i = 0; i < this.bench.length; i++) {
          const u = this.bench[i];
          if (u && u.id >= 0 && u.id <= 26 && digital.indexOf(u.id) < 0) digital.push(u.id);
        }
        if (!digital.length) this.baopaiTileId = 2;
        else this.baopaiTileId = digital[Math.min(digital.length - 1, Math.floor(this._rand() * digital.length))];
      } else if (id === 'wallUp') {
        this.maxLife += 25;
        this.life = Math.min(this.maxLife, this.life + 25);
      } else if (id === 'laizi') {
        let placed = 0;
        for (let i = 0; i < 2; i++) {
          const spot = this._benchFirstEmpty();
          if (spot < 0) {
            this.gold += p.laiziExtraGold;
            continue;
          }
          this.bench[spot] = this._makeUnit(-1, 1);
          placed += 1;
        }
        if (placed < 2) this._emit('laiziGold', { gold: (2 - placed) * p.laiziExtraGold });
      }
      this._fansCache = null;
    }

    chooseRelic(index) {
      if (!this._canPrep()) return { ok: false, reason: '战斗阶段不能选择遗物' };
      const choices = this.pendingRelicChoices;
      if (!choices.length) return { ok: false, reason: '当前没有可选遗物' };
      const idx = Number(index);
      if (!Number.isInteger(idx) || idx < 0 || idx >= choices.length) return { ok: false, reason: '遗物选项无效' };
      const id = choices[idx];
      this.relics.push(id);
      this.pendingRelicChoices = [];
      this._applyRelic(id);
      this._emit('relic', { id: id });
      this._log('获得遗物：' + (RELIC_BY_ID[id] ? RELIC_BY_ID[id].name : id));
      return { ok: true, relic: this._relicView(id) };
    }

    /* ================= 关卡与波次 ================= */

    _stageLabel(stage) {
      const tier = Math.ceil(stage / 3);
      const sub = (stage - 1) % 3;
      const subText = sub === 0 ? '普通' : (sub === 1 ? '精英潮' : 'Boss');
      return '第 ' + tier + ' 大关 · ' + subText;
    }

    _pickBossMod() {
      const k = Math.min(BOSS_MODS.length - 1, Math.floor(this._rand() * BOSS_MODS.length));
      return BOSS_MODS[k].id;
    }

    _buildSpawnPlan() {
      const p = this.p;
      const stage = this.stage;
      const tier = Math.ceil(stage / 3);
      const sub = (stage - 1) % 3;
      const plan = [];
      if (sub === 2) {
        const count = Math.round(10 + stage * 1.8);
        const duration = 28;
        for (let i = 0; i < count; i++) {
          let time = count > 1 ? (i / (count - 1)) * duration : 0;
          time += this._rand() * 0.25;
          time = Math.max(0, Math.min(duration + 0.3, time));
          plan.push({ time: time, kind: (i % 6 === 5) ? 'elite' : 'small' });
        }
        const bossCount = Math.min(4, 1 + Math.floor((tier - 1) / 2));
        const bossTimes = [4, 12, 20, 27];
        for (let i = 0; i < bossCount; i++) plan.push({ time: bossTimes[i], kind: 'boss' });
      } else {
        const count = Math.round((14 + stage * 2.6) * (sub === 1 ? 1.22 : 1));
        const duration = Math.min(32, 18 + stage * 0.5);
        for (let i = 0; i < count; i++) {
          let time = count > 1 ? (i / (count - 1)) * duration : 0;
          time += this._rand() * 0.25;
          time = Math.max(0, Math.min(duration + 0.3, time));
          plan.push({ time: time, kind: (stage >= 3 && i % 6 === 5) ? 'elite' : 'small' });
        }
      }
      plan.sort(function (a, b) { return a.time - b.time; });
      return plan;
    }

    nextStage() {
      if (this.phase !== 'waveClear') return { ok: false, reason: '只有波末结算阶段可以进入下一关' };
      const prevStage = this.stage;
      this.stage = prevStage + 1;
      this.maxBoard = maxBoardForStage(this.stage);
      const sub = (this.stage - 1) % 3;
      this.bossMod = sub === 2 ? this._pickBossMod() : null;
      if (!this.shopLocked) this._refillShop();
      if (prevStage % 3 === 0) this._rollRelicChoices();
      this.phase = 'prep';
      this._emit('stage', { stage: this.stage });
      return { ok: true, stage: this.stage, needRelic: this.pendingRelicChoices.length > 0 };
    }

    startBattle() {
      if (this.phase === 'battle') return { ok: false, reason: '战斗已在进行中' };
      if (this.phase === 'gameover') return { ok: false, reason: '本局已结束' };
      if (this.pendingRelicChoices.length > 0) return { ok: false, reason: '请先选择遗物' };
      if (this.phase === 'waveClear') {
        const r = this.nextStage();
        if (!r.ok) return r;
        if (this.pendingRelicChoices.length > 0) return { ok: false, reason: '请先选择遗物' };
      }
      if (this.phase !== 'prep') return { ok: false, reason: '当前阶段不能开战' };
      this.spawnPlan = this._buildSpawnPlan();
      this.spawnIdx = 0;
      this.enemies = [];
      this.waveTime = 0;
      this.waveLeaked = 0;
      this.waveLifeLost = 0;
      this.waveKillGold = 0;
      this.faGoldThisWave = 0;
      this.baiHealThisWave = 0;
      this.faBuffUntil = 0;
      this.phase = 'battle';
      this._fansCache = null;
      this._emit('waveStart', { stage: this.stage });
      return { ok: true, stage: this.stage };
    }

    continueEndless() {
      if (this.phase !== 'gameover' || this.outcome !== 'victory') {
        return { ok: false, reason: '只有通关后才能继续无尽挑战' };
      }
      this.endlessStarted = true;
      this.outcome = null;
      this.result = null;
      this.stage += 1;
      this.maxBoard = maxBoardForStage(this.stage);
      const sub = (this.stage - 1) % 3;
      this.bossMod = sub === 2 ? this._pickBossMod() : null;
      this._refillShop();
      this.phase = 'prep';
      this.pendingRelicChoices = [];
      this._emit('endless', { stage: this.stage });
      return { ok: true, stage: this.stage };
    }

    _endGame(outcome) {
      this._chainCasts = null;
      this.phase = 'gameover';
      this.outcome = outcome;
      this.levelChoices = null;
      this.pendingLevelUps = 0;
      if (outcome === 'victory') this.cleared = true;
      this.enemies = [];
      this.spawnPlan = [];
      this.spawnIdx = 0;
      this.waveTime = 0;
      this.result = {
        outcome: outcome,
        cleared: this.cleared,
        stage: this.stage,
        maxBoard: this.maxBoard,
        stats: Object.assign({}, this.stats, { maxFanNames: this.stats.maxFanNames.slice() }),
        relicNames: this.relics.map(function (id) { return RELIC_BY_ID[id] ? RELIC_BY_ID[id].name : id; }),
        durationSec: this.stats.gameTimeSec,
      };
      this._emit('gameover', { outcome: outcome });
    }

    /* ================= 敌人 ================= */

    _wordedSmallHp() {
      const base = this.p.enemyHpBase * Math.pow(this.p.enemyHpGrowth, this.stage - 1);
      return this.bossMod === 'vitality' ? base * 1.45 : base;
    }

    _wordedSmallSpeed() {
      const base = 36 + Math.min(14, this.stage * 0.5);
      return this.bossMod === 'swift' ? base * 1.38 : base;
    }

    _spawnEnemy(kind) {
      const p = this.p;
      const stage = this.stage;
      let hp = Math.round(p.enemyHpBase * Math.pow(p.enemyHpGrowth, stage - 1));
      let armor = Math.round(p.enemyArmorBase + stage * p.enemyArmorPerStage);
      let speed = 36 + Math.min(14, stage * 0.5);
      let leak = 3;
      if (kind === 'elite') {
        hp = Math.round(hp * 3.2); armor = Math.round(armor * 1.5); speed = speed * 0.9; leak = 8;
      } else if (kind === 'boss') {
        hp = Math.round(hp * p.bossHpMul); armor = Math.round(armor * 2); speed = 30; leak = 20;
      } else if (kind === 'split') {
        hp = Math.max(1, Math.round(this._wordedSmallHp() * 0.4));
        armor = 0; speed = this._wordedSmallSpeed() * 1.3; leak = 1;
      }
      if (kind !== 'split') {
        if (this.bossMod === 'ironclad') armor = Math.ceil(armor * 1.7);
        if (this.bossMod === 'vitality') hp = Math.round(hp * 1.45);
        if (this.bossMod === 'swift') speed = speed * 1.38;
      }
      const enemy = {
        uid: this.nextEnemyUid, kind: kind, hp: hp, maxHp: hp, armor: armor, speed: speed,
        progress: 0, leakDamage: leak, slowPct: 0, slowUntil: 0,
        armorBreak: 0, armorBreakUntil: 0, dead: false,
      };
      this.nextEnemyUid += 1;
      this.enemies.push(enemy);
      return enemy;
    }

    _enemyPos(e) { return C.pointAtProgress(e.progress, LOGIC_W, LOGIC_H); }

    _aliveCount() {
      let n = 0;
      for (const e of this.enemies) if (!e.dead) n += 1;
      return n;
    }

    _cleanupEnemies() {
      if (this.enemies.some(function (e) { return e.dead; })) {
        this.enemies = this.enemies.filter(function (e) { return !e.dead; });
      }
    }

    _activeArmorBreak(e) { return e.armorBreakUntil > this.waveTime ? e.armorBreak : 0; }

    _slowFactor(e) {
      let temp = 0;
      if (e.slowUntil > this.waveTime) temp = e.slowPct;
      const perm = this._fans().bonuses.permanentSlow;
      const totalSlow = Math.min(this.p.slowCap, 1 - (1 - temp) * (1 - perm));
      let factor = Math.max(this.p.slowFactorFloor, 1 - totalSlow);
      if (this.p.vsEnabled && this._hasEvo('evoFeng')) factor *= (1 - this.p.evoFengSlowExtra);
      return Math.max(0.1, factor);
    }

    _applySlow(e, pct, sec) {
      if (!e || e.dead) return;
      const activePct = e.slowUntil > this.waveTime ? e.slowPct : 0;
      e.slowPct = Math.max(activePct, pct);
      e.slowUntil = Math.max(this.waveTime + sec, e.slowUntil > this.waveTime ? e.slowUntil : 0);
    }

    _applyArmorBreak(e, val, sec) {
      if (!e || e.dead) return;
      const activeVal = e.armorBreakUntil > this.waveTime ? e.armorBreak : 0;
      e.armorBreak = Math.max(activeVal, val);
      e.armorBreakUntil = Math.max(this.waveTime + sec, e.armorBreakUntil > this.waveTime ? e.armorBreakUntil : 0);
    }

    _leakEnemy(e) {
      if (e.dead) return;
      e.dead = true;
      let dmg = e.leakDamage;
      if (this.p.waveLeakCapBase > 0) {
        const cap = Math.round(this.p.waveLeakCapBase + this.p.waveLeakCapPerStage * Math.max(0, this.stage - 1));
        const room = Math.max(0, cap - (this.waveLifeLost || 0));
        dmg = Math.min(e.leakDamage, room);
        this.waveLifeLost = (this.waveLifeLost || 0) + dmg;
      }
      this.life = Math.max(0, this.life - dmg);
      this.waveLeaked += 1;
      this.stats.leaks += 1;
      this._emit('leak', { kind: e.kind, damage: dmg, life: this.life });
      if (this.life <= 0) {
        this.life = 0;
        this._endGame('defeat');
      }
    }

    _addHuEnergy(v) {
      const mul = this._fans().bonuses.huEnergyMul * (this.p.vsEnabled && this.levelPicks ? (1 + (this.levelPicks.huGain || 0) * this.p.vsHuGainPerStack) : 1);
      this.huGauge = Math.min(this.p.huGaugeMax, this.huGauge + v * mul);
    }

    _gainGold(n, reason) {
      if (n <= 0) return;
      this.gold += n;
      this.stats.goldEarned += n;
      this._emit('gold', { amount: n, reason: reason });
    }

    _killEnemy(enemy, killer) {
      if (enemy.dead) return;
      enemy.dead = true;
      const p = this.p;
      this.stats.kills += 1;
      if (this.p.vsEnabled && this.phase === 'battle') {
        let xv = this.p.xpSmall;
        if (enemy.kind === 'elite') xv = this.p.xpElite;
        else if (enemy.kind === 'boss') xv = this.p.xpBoss;
        else if (enemy.kind === 'split') xv = this.p.xpSplit;
        this._grantXp(xv);
      }
      if (killer) killer.mana = Math.min(p.manaMax, killer.mana + p.manaPerKill);
      let energy = p.huGaugeKillSmall;
      if (enemy.kind === 'elite') energy = p.huGaugeKillElite;
      else if (enemy.kind === 'boss') energy = p.huGaugeKillBoss;
      else if (enemy.kind === 'split') energy = p.huGaugeKillSmall * 0.5;
      this._addHuEnergy(energy);
      let bounty = 0;
      if (enemy.kind === 'small') {
        const chance = this._relicHas('bounty') ? p.bountyRelicChance : p.smallBountyChance;
        if (this._rand() < chance) bounty = 1;
      } else if (enemy.kind === 'elite') bounty = 2;
      else if (enemy.kind === 'boss') bounty = 15;
      if (bounty > 0) {
        this.gold += bounty;
        this.stats.goldEarned += bounty;
        this.waveKillGold += bounty;
        this._emit('bounty', { kind: enemy.kind, gold: bounty });
      }
      if (this.bossMod === 'split' && enemy.kind !== 'split' && enemy.kind !== 'boss') {
        for (let i = 0; i < 2; i++) {
          const child = this._spawnEnemy('split');
          child.progress = Math.max(0, enemy.progress - 0.004 * i);
        }
      }
      this._emit('kill', { kind: enemy.kind, uid: enemy.uid });
    }

    /* ---- 伤害 ---- */

    _dealDamage(enemy, rawDamage, sourceUnit, opts) {
      opts = opts || {};
      if (!enemy || enemy.dead) return 0;
      const fans = this._fans();
      let amount = rawDamage;
      if (!opts.ignoreArmor) {
        const pen = opts.pen || 0;
        let effArmor;
        if (opts.skill) effArmor = Math.max(0, enemy.armor * 0.5 - pen);
        else effArmor = Math.max(0, enemy.armor - pen - this._activeArmorBreak(enemy));
        amount = rawDamage * 100 / (100 + effArmor * 3.2);
      }
      if (!opts.noYaojiu && fans.bonuses.yaojiuActive && enemy.hp > enemy.maxHp * this.p.yaojiuHpRatio) {
        amount *= this.p.yaojiuMul;
      }
      if (!opts.noHaidilao && this._relicHas('haidilao') && this._aliveCount() <= this.p.haidilaoThreshold) {
        amount *= this.p.haidilaoMul;
      }
      if (opts.canCrit) {
        if (this._rand() < fans.bonuses.critChance) amount *= this.p.critMul;
      }
      amount = Math.max(0, amount);
      const before = enemy.hp;
      const actual = Math.min(before, amount);
      enemy.hp = before - amount;
      if (enemy.hp <= 0) {
        enemy.hp = 0;
        this._killEnemy(enemy, sourceUnit || null);
      }
      return actual;
    }

    /* ---- 棋子数值 ---- */

    _unitDmgBase(u, def, fans) {
      let mul = fans.bonuses.globalDmgMul * this._suitLvMul(def);
      if (this.baopaiTileId !== null && u.id === this.baopaiTileId) mul *= 1.5;
      return def.dmg * this.p.starMul[u.star] * mul;
    }

    _unitRate(u, def, fans) {
      let rate = def.rate * this.p.starRateMul[u.star];
      if (fans.rateBonusUids.indexOf(u.uid) >= 0) rate *= 1 + fans.bonuses.shunziRateBonus;
      if (this.faBuffUntil > this.waveTime) rate *= 1 + this.p.faRateBuff;
      if (this._relicHas('richi') && this.waveTime < 8) rate *= 1.5;
      if (this.p.vsEnabled && this.levelPicks && this.levelPicks.rate) rate *= (1 + this.levelPicks.rate * this.p.vsRatePerStack);
      return rate;
    }

    _skillBase(u, def, fans) {
      let mul = fans.bonuses.globalDmgMul * this._suitLvMul(def);
      if (this.baopaiTileId !== null && u.id === this.baopaiTileId) mul *= 1.5;
      return def.dmg * this.p.starMul[u.star] * mul;
    }

    _findTarget(u, def) {
      const pos = slotPos(this._slotIndexOf(u));
      const rangeLimit = def.range * (this.p.vsEnabled && this.levelPicks && this.levelPicks.range ? (1 + this.levelPicks.range * this.p.vsRangePerStack) : 1);
      let best = null;
      for (const e of this._frame) {
        if (!e || e.dead) continue;
        const ep = this._enemyPos(e);
        if (Math.hypot(ep.x - pos.x, ep.y - pos.y) <= rangeLimit) {
          if (!best || e.progress > best.progress || (e.progress === best.progress && e.uid < best.uid)) best = e;
        }
      }
      return best;
    }

    _slotIndexOf(u) {
      const i = this.board.indexOf(u);
      return i < 0 ? 0 : i;
    }

    _tryCastUnit(u, def, fans) {
      const p = this.p;
      if (!u || u.id < 0) return false;
      let casts = (this._chainCasts && this._chainCasts[u.uid]) || 0;
      if (casts >= 2 || this._castDepth >= 3) return false;
      while (u.mana >= p.manaMax && casts < 2) {
        const needsTarget = def.suit === 'wan' || def.suit === 'tong' || def.suit === 'tiao';
        if (needsTarget && !this._findTarget(u, def)) return false;
        if (!needsTarget && def.id !== 32 && def.id !== 33 && this._aliveCount() === 0) return false;
        u.mana -= p.manaMax;
        this._castDepth += 1;
        this._castSkill(u, def, fans);
        this._castDepth -= 1;
        casts += 1;
        if (this._chainCasts) this._chainCasts[u.uid] = casts;
        if (this.phase !== 'battle') return true;
      }
      return true;
    }

    _castSkill(u, def, fans) {
      const p = this.p;
      const base = this._skillBase(u, def, fans);
      const target = this._findTarget(u, def);
      const live = this._frame.filter(function (e) { return e && !e.dead; });

      if (def.suit === 'wan') {
        if (!target) return;
        const others = live.filter(function (e) { return e !== target; })
          .sort(function (a, b) {
            const da = Math.abs(a.progress - target.progress), db = Math.abs(b.progress - target.progress);
            if (da !== db) return da - db;
            return a.uid - b.uid;
          })
          .slice(0, 4);
        const targets = [target].concat(others);
        for (const e of targets) this._dealDamage(e, 2.6 * base, u, { skill: true, pen: def.pen });
        this._emit('skill', { uid: u.uid, skill: 'wan', targets: targets.map(function (e) { return e.uid; }) });
        return;
      }
      if (def.suit === 'tong') {
        if (!target) return;
        const pos = this._enemyPos(target);
        const radius = def.splash + 45;
        const hit = [];
        for (const e of live) {
          const ep = this._enemyPos(e);
          if (Math.hypot(ep.x - pos.x, ep.y - pos.y) <= radius) hit.push(e);
        }
        for (const e of hit) this._dealDamage(e, 2.3 * base, u, { skill: true, pen: def.pen });
        this._emit('skill', { uid: u.uid, skill: 'tong', targets: hit.map(function (e) { return e.uid; }) });
        return;
      }
      if (def.suit === 'tiao') {
        if (!target) return;
        let cur = target;
        for (let i = 0; i < 5; i++) {
          if (!cur || cur.dead) {
            cur = this._findTarget(u, def);
            if (!cur) break;
          }
          this._dealDamage(cur, 0.8 * base, u, { skill: true, pen: def.pen });
          if (cur.dead) cur = null;
        }
        if (target && !target.dead) this._applySlow(target, p.tiaoSlowPct, p.tiaoSlowSec);
        this._emit('skill', { uid: u.uid, skill: 'tiao' });
        return;
      }
      if (def.suit === 'feng') {
        const targets = live.slice();
        for (const e of targets) {
          this._dealDamage(e, 1.4 * base, u, { skill: true, pen: def.pen });
          if (!e.dead) {
            this._applySlow(e, p.windSkillSlowPct, p.windSkillSlowSec);
            this._applyArmorBreak(e, p.windSkillArmorBreak, p.windSkillArmorBreakSec);
          }
        }
        if (this.p.vsEnabled && this._hasEvo('evoFeng')) {
          for (const a of this.board) {
            if (!a || a === u) continue;
            a.mana = Math.min(p.manaMax, a.mana + p.evoFengManaGive);
          }
          this._emit('evoAura', { kind: 'evoFeng' });
        }
        this._emit('skill', { uid: u.uid, skill: 'feng', targets: targets.map(function (e) { return e.uid; }) });
        return;
      }
      if (def.id === 31) {
        let best = null;
        for (const e of live) if (!best || e.hp > best.hp || (e.hp === best.hp && e.uid < best.uid)) best = e;
        if (!best) return;
        const mul = best.kind === 'boss' ? 6.5 * 1.3 : 6.5;
        this._dealDamage(best, mul * base, u, { skill: true, pen: def.pen });
        this._emit('skill', { uid: u.uid, skill: 'zhong', target: best.uid });
        return;
      }
      if (def.id === 32) {
        const want = 1 + u.star;
        const faCap = (this.p.vsEnabled && this._hasEvo('evoFa')) ? p.faGoldCapPerWave * 2 : p.faGoldCapPerWave;
        const room = Math.max(0, faCap - this.faGoldThisWave);
        const gain = Math.min(want, room);
        this.faGoldThisWave += gain;
        if (gain > 0) this._gainGold(gain, 'fa');
        this.faBuffUntil = this.waveTime + p.faRateBuffSec;
        this._emit('skill', { uid: u.uid, skill: 'fa', gold: gain });
        return;
      }
      if (def.id === 33) {
        const want = 3 + u.star * 2;
        const room = Math.max(0, p.baiHealCapPerWave - this.baiHealThisWave);
        const heal = Math.min(want, room, Math.max(0, this.maxLife - this.life));
        if (heal > 0) {
          this.baiHealThisWave += heal;
          this.life = Math.min(this.maxLife, this.life + heal);
        }
        const allies = this.board.filter(function (x) { return x && x.id >= 0; });
        for (const a of allies) {
          a.mana = Math.min(p.manaMax, a.mana + p.baiManaRestore);
          if (a !== u && a.mana >= p.manaMax && this._castDepth < 3) {
            const adef = defOf(a.id);
            this._tryCastUnit(a, adef, fans);
          }
        }
        this._emit('skill', { uid: u.uid, skill: 'bai', heal: heal });
        return;
      }
    }

    _unitAttack(u, def, target, fans) {
      const p = this.p;
      const raw = this._unitDmgBase(u, def, fans);
      this._dealDamage(target, raw, u, { pen: def.pen, canCrit: true });
      u.mana = Math.min(p.manaMax, u.mana + p.manaPerHit);
      if (def.splash > 0 && !target.dead) {
        const pos = this._enemyPos(target);
        const others = this._frame.filter(function (e) {
          return e && !e.dead && e !== target;
        });
        for (const e of others) {
          const ep = this._enemyPos(e);
          if (Math.hypot(ep.x - pos.x, ep.y - pos.y) <= def.splash) {
            this._dealDamage(e, raw * p.splashRatio, u, { pen: def.pen });
          }
        }
      }
      if (def.suit === 'feng') {
        this._applySlow(target, p.windSlowPct, p.windSlowSec);
        this._applyArmorBreak(target, p.windArmorBreak, p.windArmorBreakSec);
      }
      if (def.id === 32) {
        u.hitCount += 1;
        const faMod = (p.vsEnabled && this._hasEvo('evoFa')) ? p.evoFaHitMod : 5;
        if (u.hitCount % faMod === 0) this._gainGold(1, 'faHit');
      }
      if (p.vsEnabled && this._hasEvo('evoShunzi') && (def.suit === 'wan' || def.suit === 'tong' || def.suit === 'tiao')) {
        const uPos = slotPos(this._slotIndexOf(u));
        const rangeLimit = def.range * (this.levelPicks && this.levelPicks.range ? (1 + this.levelPicks.range * p.vsRangePerStack) : 1);
        const others = this._frame.filter(function (e) { return e && !e.dead && e !== target; }).sort(function (a, b) { return b.progress - a.progress; });
        const shots = [];
        for (const e of others) {
          if (shots.length >= 2) break;
          const ep = this._enemyPos(e);
          if (Math.hypot(ep.x - uPos.x, ep.y - uPos.y) <= rangeLimit) {
            shots.push({ x: ep.x, y: ep.y });
            this._dealDamage(e, raw * p.evoShunziSubRatio, u, { pen: def.pen });
          }
        }
        if (shots.length) this._emit('evoShot', { uid: u.uid, shots: shots });
      }
      if (p.vsEnabled && this._hasEvo('evoKezi') && target) {
        if (this._rand() < p.evoKeziProcChance) {
          const tPos = this._enemyPos(target);
          let hitN = 0;
          for (const e of this._frame.slice()) {
            if (!e || e.dead) continue;
            const ep = this._enemyPos(e);
            if (Math.hypot(ep.x - tPos.x, ep.y - tPos.y) <= 80) {
              this._dealDamage(e, raw * p.evoKeziSplashMul, u, { pen: def.pen });
              hitN += 1;
              if (hitN >= 3) break;
            }
          }
          if (hitN > 0) this._emit('evoBlast', { kind: 'kezi', x: tPos.x, y: tPos.y, r: 80 });
        }
      }
      this._emit('hit', { uid: u.uid, target: target.uid, skill: 0 });
    }

    _tickUnit(u, dt) {
      const p = this.p;
      const fans = this._fans();
      const def = defOf(u.id);
      if (!def || u.id < 0) return;
      const isZi = def.suit === 'feng' || def.suit === 'jian';
      const regenMul = (isZi && this._relicHas('windCharge')) ? p.starChargedManaMul : 1;
      u.mana = Math.min(p.manaMax, u.mana + p.manaPerSec * regenMul * dt);
      this._tryCastUnit(u, def, fans);
      if (u.atkCd > 0) u.atkCd = Math.max(0, u.atkCd - dt);
      if (u.atkCd <= 0) {
        const target = this._findTarget(u, def);
        if (target) {
          u.atkCd = 1 / Math.max(0.05, this._unitRate(u, def, fans));
          this._unitAttack(u, def, target, fans);
          if (u.mana >= p.manaMax) this._tryCastUnit(u, def, fans);
        } else {
          u.atkCd = 0;
        }
      }
    }

    /* ================= 胡牌 ================= */

    triggerHu() {
      const p = this.p;
      if (this.phase !== 'battle') return { ok: false, reason: '只有战斗中可以胡牌' };
      if (this.huGauge < p.huGaugeMax) return { ok: false, reason: '胡牌能量不足' };
      const targets = this.enemies.filter(function (e) { return !e.dead; });
      if (!targets.length) return { ok: false, reason: '场上没有敌人' };
      this.huGauge = Math.max(0, this.huGauge - p.huGaugeMax);
      const fans = this._fans();
      const fan = fans.totalFan;
      const fanNames = fans.fanNames.slice();
      const dmgPerEnemy = Math.round(p.huBaseDamage * (1 + 0.1 * (this.stage - 1)) * fan * (1 + this._huDmgBonus()));
      let actual = 0;
      for (const e of targets) {
        actual += this._dealDamage(e, dmgPerEnemy, null, { ignoreArmor: true, noYaojiu: true, noHaidilao: true, isHu: true });
      }
      const nominal = dmgPerEnemy * targets.length;
      this.stats.huCount += 1;
      this.stats.totalHuDamage += actual;
      if (nominal > this.stats.maxHuTotalDamage) this.stats.maxHuTotalDamage = nominal;
      if (fan > this.stats.maxFan) {
        this.stats.maxFan = fan;
        this.stats.maxFanNames = fanNames;
      }
      if (p.vsEnabled) {
        this.checkEvolutions();
        if (this._hasEvo('evoSanyuan')) {
          const aliveT = targets.filter(function (e) { return !e.dead; }).sort(function (a, b) { return (b.hp - a.hp) || (a.uid - b.uid); }).slice(0, 3);
          if (aliveT.length) {
            const pts = aliveT.map((e) => this._enemyPos(e));
            for (const e of aliveT) this._dealDamage(e, Math.round(dmgPerEnemy * p.evoSanyuanRatio), null, { ignoreArmor: true, noYaojiu: true, noHaidilao: true, isHu: true });
            this._emit('evoBlast', { kind: 'sanyuan', points: pts });
          }
        }
        if (this._hasEvo('evoHu')) {
          const rest = this.enemies.filter(function (e) { return !e.dead; });
          if (rest.length) {
            for (const e of rest) this._dealDamage(e, Math.round(dmgPerEnemy * p.evoHuWaveRatio), null, { ignoreArmor: true, noYaojiu: true, noHaidilao: true, isHu: true });
            this._emit('evoBlast', { kind: 'man', count: rest.length });
          }
        }
      }
      this._emit('hu', { fan: fan, fanNames: fanNames, dmgPerEnemy: dmgPerEnemy, targetCount: targets.length });
      this._cleanupEnemies();
      return { ok: true, fan: fan, fanNames: fanNames, dmgPerEnemy: dmgPerEnemy, targetCount: targets.length, totalDamage: nominal };
    }

    /* ================= 自动上阵 ================= */

    _unitPower(u) {
      const def = defOf(u.id);
      if (!def || u.id < 0) return -1;
      return def.dmg * def.rate * this.p.starMul[u.star];
    }

    autoArrange() {
      if (!this._canPrep()) return { ok: false, reason: '战斗阶段不能摆阵' };
      let moved = 0;
      let guard = 0;
      while (this._boardCount() < this.maxBoard && guard < this.maxBoard * 2) {
        guard += 1;
        const curUnits = this._boardUnits();
        const curFan = computeFans(curUnits, this.relics, this.p).totalFan;
        let bestBench = -1, bestScore = -Infinity;
        for (let i = 0; i < this.bench.length; i++) {
          const u = this.bench[i];
          if (!u || u.id < 0) continue;
          const hypo = curUnits.concat([{ uid: u.uid, id: u.id, star: u.star }]);
          const gain = computeFans(hypo, this.relics, this.p).totalFan - curFan;
          const score = gain * 1000 + this._unitPower(u);
          if (score > bestScore) { bestScore = score; bestBench = i; }
        }
        if (bestBench < 0) break;
        let slot = -1;
        for (let i = 0; i < this.maxBoard && i < this.board.length; i++) if (!this.board[i]) { slot = i; break; }
        if (slot < 0) break;
        const unit = this.bench[bestBench];
        this.board[slot] = unit;
        this.bench[bestBench] = null;
        this._fansCache = null;
        moved += 1;
      }
      this._fansCache = null;
      return { ok: true, movedCount: moved };
    }

    /* ================= 推进 ================= */

    step(seconds) {
      const dt = Number(seconds);
      if (!(dt > 0)) return { ok: true, steps: 0 };
      if (this.phase !== 'battle') return { ok: true, steps: 0 };
      if (!this.autoLevelUp && this.levelChoices) return { ok: true, steps: 0, pausedForChoice: true };
      this._stepAcc += dt;
      let steps = 0;
      while (this._stepAcc >= DT - 1e-9 && this.phase === 'battle') {
        this._substep();
        this._stepAcc -= DT;
        steps += 1;
        if (steps > 40000) break;
      }
      return { ok: true, steps: steps };
    }

    _substep() {
      const p = this.p;
      this.waveTime += DT;
      this.stats.gameTimeSec += DT;
      this._fansCache = computeFans(this._boardUnits(), this.relics, p);
      while (this.spawnIdx < this.spawnPlan.length && this.spawnPlan[this.spawnIdx].time <= this.waveTime) {
        this._spawnEnemy(this.spawnPlan[this.spawnIdx].kind);
        this.spawnIdx += 1;
      }
      this._frame = this.enemies.slice();
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.dead) continue;
        e.progress += e.speed * this._slowFactor(e) * DT / pathLengthPx;
        if (e.progress >= 1) {
          this._leakEnemy(e);
          if (this.phase !== 'battle') return;
        }
      }
      this._addHuEnergy(p.huGaugePerSec * DT);
      if (p.vsEnabled) {
        this._evoAcc += DT;
        if (this._evoAcc >= 0.5) { this._evoAcc -= 0.5; this.checkEvolutions(); }
      }
      this._chainCasts = Object.create(null);
      this._castDepth = 0;
      const lim = Math.min(this.maxBoard, this.board.length);
      for (let i = 0; i < lim; i++) {
        const u = this.board[i];
        if (!u) continue;
        this._tickUnit(u, DT);
        if (this.phase !== 'battle') return;
      }
      this._cleanupEnemies();
      if (this.autoHu && this.huGauge >= p.huGaugeMax && this.enemies.length > 0) {
        this.triggerHu();
      }
      this._cleanupEnemies();
      if (this.waveTime >= p.waveMaxDuration && this.enemies.length > 0) {
        this.spawnIdx = this.spawnPlan.length;
        const remain = this.enemies.slice();
        for (const e of remain) {
          this._leakEnemy(e);
          if (this.phase !== 'battle') return;
        }
        this._cleanupEnemies();
      }
      if (this.phase === 'battle' && this.spawnIdx >= this.spawnPlan.length && this.enemies.length === 0) {
        this._endWave();
      }
      this._chainCasts = null;
    }

    _endWave() {
      const p = this.p;
      this._chainCasts = null;
      const startGold = this.gold;
      const leaked = this.waveLeaked;
      const waveWin = leaked === 0;
      if (waveWin) { this.winStreak += 1; this.loseStreak = 0; }
      else { this.loseStreak += 1; this.winStreak = 0; }
      const baseGold = p.waveBaseGold;
      const interest = Math.min(this.getInterestCap(), Math.floor(startGold / p.interestPer));
      const streakBonus = streakBonusFor(this.winStreak || this.loseStreak);
      const fans = this._fans();
      const fanBonus = (waveWin && fans.flags.dayuansan) ? p.dayuansanGold : 0;
      let relicGold = 0;
      if (waveWin && this._relicHas('bounty')) relicGold += p.bountyRelicGold;
      const killGold = this.waveKillGold;
      const payouts = baseGold + interest + streakBonus + fanBonus + relicGold;
      this.gold += payouts;
      this.stats.goldEarned += payouts;
      this.lastWaveResult = {
        stage: this.stage, waveWin: waveWin, leaked: leaked, baseGold: baseGold,
        interest: interest, streakBonus: streakBonus, fanBonus: fanBonus, relicGold: relicGold,
        killGold: killGold, startGold: startGold, endGold: this.gold,
      };
      this.enemies = [];
      this.spawnPlan = [];
      this.spawnIdx = 0;
      this.waveTime = 0;
      this.waveLeaked = 0;
      this.waveLifeLost = 0;
      this.waveKillGold = 0;
      this.faGoldThisWave = 0;
      this.baiHealThisWave = 0;
      this.faBuffUntil = 0;
      this._emit('waveEnd', { waveWin: waveWin, leaked: leaked });
      if (this.stage >= p.totalStages && !this.endlessStarted && this.life > 0) {
        this._endGame('victory');
        return;
      }
      this.phase = 'waveClear';
    }

    /* ================= 快照与存档 ================= */

    _viewUnit(u, fans) {
      const def = defOf(u.id);
      const effDmg = u.id >= 0 ? this._unitDmgBase(u, def, fans) : 0;
      const effRate = u.id >= 0 ? this._unitRate(u, def, fans) : 0;
      return {
        uid: u.uid, id: u.id, name: def.name, faceText: def.faceText,
        suit: def.suit, rank: def.rank, star: u.star, tiles: u.tiles, cost: def.cost,
        mana: u.mana, atkCd: u.atkCd, hitCount: u.hitCount,
        role: def.role, skillName: def.skillName, dmg: def.dmg, rate: def.rate,
        effDmg: effDmg, effRate: effRate, pen: def.pen, range: def.range, splash: def.splash,
        sellPrice: u.id >= 0 ? def.cost * u.star : 0,
      };
    }

    _viewShopItem(item) {
      if (!item) return null;
      const def = defOf(item.id);
      return {
        id: item.id, name: def.name, faceText: def.faceText, suit: def.suit, rank: def.rank,
        cost: def.cost, role: def.role, poolLeft: this.poolLeft[item.id],
      };
    }

    _viewEnemy(e) {
      const pos = this._enemyPos(e);
      return {
        uid: e.uid, kind: e.kind, hp: e.hp, maxHp: e.maxHp, armor: e.armor,
        effectiveArmor: Math.max(0, e.armor - this._activeArmorBreak(e)),
        progress: e.progress, x: pos.x, y: pos.y,
        slowed: e.slowUntil > this.waveTime, armorBroken: e.armorBreakUntil > this.waveTime,
      };
    }

    getSnapshot() {
      const p = this.p;
      const fans = computeFans(this._boardUnits(), this.relics, p);
      const board = new Array(this.board.length).fill(null);
      for (let i = 0; i < this.board.length; i++) {
        if (!this.board[i]) continue;
        const view = this._viewUnit(this.board[i], fans);
        view.locked = i >= this.maxBoard;
        board[i] = view;
      }
      const bench = new Array(this.bench.length).fill(null);
      for (let i = 0; i < this.bench.length; i++) {
        if (!this.bench[i]) continue;
        bench[i] = this._viewUnit(this.bench[i], fans);
      }
      const alive = this.enemies.filter(function (e) { return !e.dead; });
      const preview = {
        fan: fans.totalFan, fanNames: fans.fanNames.slice(),
        dmgPerEnemy: Math.round(p.huBaseDamage * (1 + 0.1 * (this.stage - 1)) * fans.totalFan * (1 + this._huDmgBonus())),
      };
      preview.estTotalDamage = preview.dmgPerEnemy * alive.length;
      return {
        phase: this.phase, outcome: this.outcome, cleared: this.cleared, endlessStarted: this.endlessStarted,
        stage: this.stage, tier: Math.ceil(this.stage / 3), sub: (this.stage - 1) % 3,
        stageLabel: this._stageLabel(this.stage), maxBoard: this.maxBoard,
        boardCount: this._boardCount(),
        gold: this.gold, life: this.life, maxLife: this.maxLife,
        interestCap: this.getInterestCap(), refreshCost: this.getRefreshCost(),
        interest: Math.min(this.getInterestCap(), Math.floor(this.gold / p.interestPer)),
        winStreak: this.winStreak, loseStreak: this.loseStreak,
        nextStreakBonus: streakBonusFor(this.winStreak || this.loseStreak),
        shop: this.shop.map(this._viewShopItem.bind(this)),
        shopLocked: this.shopLocked, autoMerge: this.autoMerge, autoHu: this.autoHu,
        poolLeft: this.poolLeft.slice(),
        board: board, bench: bench,
        relics: this.relics.map(this._relicView.bind(this)),
        baopaiTileId: this.baopaiTileId,
        pendingRelicChoices: this.pendingRelicChoices.map(this._relicView.bind(this)),
        fans: {
          activeIds: fans.activeIds.slice(), list: cloneJson(fans.list),
          totalFan: fans.totalFan, fanNames: fans.fanNames.slice(),
          bonuses: Object.assign({}, fans.bonuses, { rateBonusUids: fans.rateBonusUids.slice() }),
        },
        fanHints: cloneJson(fans.hints),
        level: this.level, xp: this.xp, xpNeeded: this._expNeeded(), vsEnabled: !!this.p.vsEnabled,
        autoLevelUp: this.autoLevelUp, pendingLevelUps: this.pendingLevelUps,
        levelChoices: this.levelChoices ? cloneJson(this.levelChoices) : null,
        levelPicks: Object.assign({}, this.levelPicks), refreshTokens: this.refreshTokens,
        evolutions: this.evolutions.slice(), evolutionList: this._evoStatusView(),
        huGauge: this.huGauge, huGaugeMax: p.huGaugeMax,
        canHu: this.phase === 'battle' && this.huGauge >= p.huGaugeMax && alive.length > 0,
        huPreview: preview,
        bossMod: this._bossModView(), bossModTip: this._bossModTip(),
        enemies: alive.map(this._viewEnemy.bind(this)),
        spawnRemaining: Math.max(0, this.spawnPlan.length - this.spawnIdx),
        waveTime: this.waveTime,
        lastWaveResult: this.lastWaveResult ? cloneJson(this.lastWaveResult) : null,
        stats: Object.assign({}, this.stats, { maxFanNames: this.stats.maxFanNames.slice() }),
        result: this.result ? cloneJson(this.result) : null,
        pathLengthPx: pathLengthPx,
      };
    }

    getResult() { return this.result ? cloneJson(this.result) : null; }

    drainEvents() {
      const copy = this.events.slice();
      this.events = [];
      return copy;
    }

    _toState() {
      return {
        seed: this.seed, rngState: this.rngState, p: this.p,
        phase: this.phase, outcome: this.outcome, cleared: this.cleared, endlessStarted: this.endlessStarted,
        stage: this.stage, maxBoard: this.maxBoard, nextUid: this.nextUid, nextEnemyUid: this.nextEnemyUid,
        poolLeft: this.poolLeft, shop: this.shop, board: this.board, bench: this.bench,
        gold: this.gold, life: this.life, maxLife: this.maxLife,
        winStreak: this.winStreak, loseStreak: this.loseStreak,
        shopLocked: this.shopLocked, autoMerge: this.autoMerge, autoHu: this.autoHu,
        huGauge: this.huGauge, relics: this.relics, baopaiTileId: this.baopaiTileId,
        pendingRelicChoices: this.pendingRelicChoices, bossMod: this.bossMod,
        spawnPlan: this.spawnPlan, spawnIdx: this.spawnIdx, enemies: this.enemies,
        waveTime: this.waveTime, waveLeaked: this.waveLeaked, waveLifeLost: this.waveLifeLost || 0, waveKillGold: this.waveKillGold,
        faGoldThisWave: this.faGoldThisWave, baiHealThisWave: this.baiHealThisWave,
        faBuffUntil: this.faBuffUntil,
        level: this.level, xp: this.xp, levelPicks: this.levelPicks, levelChoices: this.levelChoices,
        pendingLevelUps: this.pendingLevelUps, autoLevelUp: this.autoLevelUp, refreshTokens: this.refreshTokens,
        evolutions: this.evolutions, evoAcc: this._evoAcc,
        lastWaveResult: this.lastWaveResult, result: this.result, stats: this.stats,
        stepAcc: this._stepAcc,
      };
    }

    _applyState(d) {
      this.seed = d.seed;
      this.rngState = d.rngState;
      this.p = d.p;
      this.phase = d.phase;
      this.outcome = d.outcome;
      this.cleared = d.cleared;
      this.endlessStarted = d.endlessStarted;
      this.stage = d.stage;
      this.maxBoard = d.maxBoard;
      this.nextUid = d.nextUid;
      this.nextEnemyUid = d.nextEnemyUid;
      this.poolLeft = d.poolLeft;
      this.shop = d.shop;
      this.board = d.board;
      this.bench = d.bench;
      this.gold = d.gold;
      this.life = d.life;
      this.maxLife = d.maxLife;
      this.winStreak = d.winStreak;
      this.loseStreak = d.loseStreak;
      this.shopLocked = d.shopLocked;
      this.autoMerge = d.autoMerge;
      this.autoHu = d.autoHu;
      this.huGauge = d.huGauge;
      this.relics = d.relics;
      this.baopaiTileId = d.baopaiTileId;
      this.pendingRelicChoices = d.pendingRelicChoices;
      this.bossMod = d.bossMod;
      this.spawnPlan = d.spawnPlan;
      this.spawnIdx = d.spawnIdx;
      this.enemies = d.enemies;
      this.waveTime = d.waveTime;
      this.waveLeaked = d.waveLeaked;
      this.waveLifeLost = typeof d.waveLifeLost === 'number' ? d.waveLifeLost : 0;
      this.waveKillGold = d.waveKillGold;
      this.faGoldThisWave = d.faGoldThisWave;
      this.baiHealThisWave = d.baiHealThisWave;
      this.faBuffUntil = d.faBuffUntil;
      this.level = typeof d.level === 'number' ? d.level : 1;
      this.xp = typeof d.xp === 'number' ? d.xp : 0;
      this.levelPicks = d.levelPicks || {};
      this.levelChoices = d.levelChoices || null;
      this.pendingLevelUps = typeof d.pendingLevelUps === 'number' ? d.pendingLevelUps : 0;
      this.autoLevelUp = typeof d.autoLevelUp === 'boolean' ? d.autoLevelUp : this.p.autoLevelUp !== false;
      this.refreshTokens = typeof d.refreshTokens === 'number' ? d.refreshTokens : 0;
      this.evolutions = d.evolutions || [];
      this._evoAcc = typeof d.evoAcc === 'number' ? d.evoAcc : 0;
      this.lastWaveResult = d.lastWaveResult;
      this.result = d.result;
      this.stats = d.stats;
      this._stepAcc = d.stepAcc;
      this.events = [];
      this.logs = [];
      this._frame = [];
      this._fansCache = null;
      this._chainCasts = null;
      this._castDepth = 0;
    }

    serialize() { return JSON.stringify(this._toState()); }

    static deserialize(str) {
      const data = JSON.parse(str);
      const g = new MahjongGame({ seed: data.seed, params: data.p });
      g._applyState(data);
      return g;
    }
  }

  const API = {
    MahjongGame: MahjongGame,
    DEFAULT_MJ_PARAMS: DEFAULT_MJ_PARAMS,
    TILE_DEFS: TILE_DEFS,
    RELIC_DEFS: RELIC_DEFS,
    FAN_DEFS: FAN_DEFS,
    BOSS_MODS: BOSS_MODS,
    SHOP_ODDS: SHOP_ODDS,
    BOARD_SLOTS: BOARD_SLOTS,
    LAIZI_DEF: LAIZI_DEF,
    LEVEL_UP_DEFS: LEVEL_UP_DEFS,
    EVOLUTION_DEFS: EVOLUTION_DEFS,
    computeFans: computeFans,
    pathLengthPx: pathLengthPx,
    maxBoardForStage: maxBoardForStage,
    streakBonusFor: streakBonusFor,
    shopOddsForStage: shopOddsForStage,
    slotPos: slotPos,
    LOGIC_W: LOGIC_W, LOGIC_H: LOGIC_H,
  };
  root.TDSimMahjong = API;
  if (typeof module === 'object' && module.exports) module.exports = API;
})(typeof self !== 'undefined' ? self : globalThis);
