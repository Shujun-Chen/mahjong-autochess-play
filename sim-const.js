/* 参数与常量模块：浏览器与 Node 共用 */
(function (root) {
  'use strict';
  const WEAR_TIERS = ['新', '旧', '裂', '塌'];
  const MODULES = ['主窑', '外墙', '烟囱', '门', '栈道', '粮仓'];
  const STRONG_TYPES = ['护甲', '快速', '分裂'];
  const STRATEGIES = ['保守', '均衡', '贪'];
  const ACTIONS = ['修窑', '升塔', '换策略', '不做', '挂构件'];
  const BASE_TOWERS = ['直射', '连射', '溅射'];
  const BRANCHES = ['破甲', '速射', '群伤'];
  const ARTIFACT_CATEGORY_NAMES = ['穿透范围', '耐久护甲', '攻速连锁'];
  const DEFAULT_FUSIONS = [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11]];

  const DEFAULT_PARAMS = {
    cycleSeconds: 100, calmRatio: 0.4, denseRatio: 0.4,
    cooldownSeconds: 90, maxReserve: 2, refundRate: 0.6,
    maxRepairPoints: 18,
    breachIncomeMul: 0.6, breachIncomeCycles: 5,
    difficultyBase: 1.10,
    unfocusedTimeScale: 0.25,
    catchupMaxRealSeconds: 5, catchupMaxGameSeconds: 1000,
    logicStepHz: 10,
    nightEventRealMinutes: 30, nightMaxPerNight: 6,
    nightRewardChance: 0.08, nightResourceShare: 0.7,
    nightProfile: 'default',
    moduleEffect: 0.05,
    breachGraceSeconds: 120, // 已定机制：受创后多少游戏秒内不重复触发受创（基准 120，0=关闭对照）
    counterStrictness: 1,     // 已定机制：分支专治强克制强度（1=强克制，0=软克制对照）
    counterBonusMul: 2.2,     // 强克制下专治分支对目标强怪伤害倍率
    nonCounterMulArmor: 0.2,  // 强克制下非破甲打护甲怪伤害倍率
    nonCounterMulFast: 0.35,  // 强克制下非速射打快速怪伤害倍率
    nonCounterMulSplit: 0.45, // 强克制下非群伤打分裂伤害倍率
    powerCreepPerCycle: 0,    // 已退役实验参数：每周期强度微爬（正式预设恒为 0，仅留作对照）
    chimneyCycleReductionSec: 5, strongEarlySec: 5, doorCooldownAddSec: 5,

    // ---- 可调平衡与实验参数（含已定阈值，条目性质以 DESIGN 为准） ----
    startDifficulty: 0, autoRetireDifficulty: 12, wearPersistMode: 'visual', richGoldThreshold: 800, autoBuyRepairPointWhenRich: true, // autoRetireDifficulty 已定基准 12（0=不自动收工对照）；autoBuyRepairPointWhenRich 已于 2026-12-27 拍板默认开启
    maxSlots: 7,
    pathLengthScale: 1.0,
    strongPerWindowMin: 1, strongPerWindowMax: 2,
    baseIntegrityMax: 20, integrityRegenPerSec: 0.013, smallLeakDamage: 1, strongLeakDamage: 5,
    wallLeakPerTier: 5,
    consecutiveBreachMaxGapCycles: 1,
    startGold: 160, smallGold: 9, strongGold: 36,
    enemyHpBase: 135, enemySpeedBase: 0.024,
    armorValue: 38, strongHpMul: 9.1, fastSpeedMul: 2.1, fastHpMul: 3.4,
    splitHpMul: 4.4, splitChildCount: 2, splitChildHpRatio: 0.7,
    spawnRateCalm: 0.30, spawnRatePeak: 1.05, spawnRateScale: 0.5,

    towerBase: {
      '直射': { cost: 70, range: 105, rate: 0.95, dmg: 26, pen: 8, splash: 0 },
      '连射': { cost: 60, range: 82, rate: 2.8, dmg: 9, pen: 2, splash: 0 },
      '溅射': { cost: 85, range: 95, rate: 0.5, dmg: 19, pen: 3, splash: 34 }
    },
    branchMul: {
      '破甲': { dmg: 1.15, rate: 0.9, range: 1.05, penAdd: 36, penMul: 3, splashMul: 0.4, splashAdd: 0 },
      '速射': { dmg: 0.88, rate: 1.65, range: 1.05, penAdd: 0, penMul: 0.6, splashMul: 1.0, splashAdd: 0 },
      '群伤': { dmg: 0.95, rate: 1.0, range: 1.0, penAdd: 0, penMul: 0.7, splashAdd: 26, splashMul: 1.5 }
    },
    upgradeMul: 1.08, upgradeCostMul: 1.0, upgradeCostExpBase: 1.42, maxTowerLevel: 20,

    repairPointGoldCost: 60,
    repairPointEveryCleanCycles: 4, // 已定口径：连续 N 个无受创呼吸周期额外得 1 修复点（基准 4，0=关闭）
    repairKilnGoldCost: 25,
    // 修复点开关（2026-12-27 用户拍板候选乙加转正为默认开启，参数页可关回手动）：
    //   repairPointAutoSpend = 修复点常设指令，priority=自动托管下每 REPAIR_POINT_AUTO_EVERY_SEC 游戏秒按 REPAIR_POINT_AUTO_ORDER 的优先级（默认），off=不自动花；
    //   把修复点花在「局内塌档效果正在生效、外观也在塌档」的模块上，一次至多 REPAIR_POINT_AUTO_MAX 点，富余时不修粮仓
    repairPointAutoSpend: 'priority',
    repairKilnClearsRunWear: false, // 实验旋钮（三档定位候选用，未拍板）：修窑把该模块的本局磨损清零，而不是只降一档

    chimneyRealHoursPerTier: 2.0,
    boardwalkRealHoursPerTier: 1.5,
    goldFullSeconds: 150, goldFullThreshold: 800,

    nightGoldReward: 80, nightRepairPointReward: 1,

    artifactEnabled: true, artifactCount: 12, artifactMaxPerTower: 2,
    artifactEveryCycles: 4, artifactDeckCopies: 3, artifactReturnMax: 3, artifactOverflowGold: 50,
    pairBonusMul: 1.8, // 「对子」：同名 2 张在同塔合成占 1 槽，原单维效果放大倍率（用户定名「对子」，基准 1.8）
    fusionClusterRatio: 0, // 对照旋钮（保持 0 牌袋洗牌已定）：牌序中「跨件合体搭档成块相邻」的比例，0=纯随机洗牌保持现状
    artifactStatBonus: 0.18, leakReducePerArtifact: 0.06, maxLeakReduce: 0.4,
    fusionLevelBonus: 4.5, // 已定：合体再升档数基准 4.5（用户拍板，在 upgradeMul 1.08 下伤害约 1.41 倍）

    denseEnemyThreshold: 10, goldHighThreshold: 100,
    bucketGoldMode: 'relative', // relative=按典型塔造价相对判定金少；fixed=固定阈值
    bucketLowHpRatio: 0.5,
  };

  function buildDefaultArtifacts() {
    const list = [];
    const cat0Dims = [['pen', '穿透'], ['rangeMul', '射程'], ['pen', '穿透'], ['rangeMul', '射程']];
    for (let c = 0; c < 3; c++) {
      for (let i = 1; i <= 4; i++) {
        let dimKey, label;
        if (c === 0) { dimKey = cat0Dims[i - 1][0]; label = cat0Dims[i - 1][1]; }
        else if (c === 1) { dimKey = 'leakReduce'; label = '外墙减伤'; }
        else { dimKey = 'rateMul'; label = '攻速'; }
        list.push({ id: c * 4 + (i - 1), name: ARTIFACT_CATEGORY_NAMES[c] + i, category: ARTIFACT_CATEGORY_NAMES[c], dimKey, dimLabel: label });
      }
    }
    return list;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashSeed(a, b) {
    let h = ((a >>> 0) ^ Math.imul(b >>> 0, 0x9E3779B1)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B) >>> 0;
    return (h ^ (h >>> 13)) >>> 0;
  }
  function smoothstep(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  }

  const PATH_CONTROL = [
    [0.03, 0.20], [0.24, 0.20], [0.44, 0.24], [0.52, 0.42],
    [0.42, 0.55], [0.22, 0.62], [0.20, 0.80], [0.42, 0.83],
    [0.68, 0.78], [0.86, 0.70], [0.96, 0.56]
  ];
  const PATH_POINTS = (function () {
    const pts = [], segs = PATH_CONTROL.length - 1, N = 240;
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * segs, idx = Math.min(segs - 1, Math.floor(u));
      const t = u - idx, t2 = t * t, t3 = t2 * t;
      const p0 = PATH_CONTROL[Math.max(0, idx - 1)], p1 = PATH_CONTROL[idx], p2 = PATH_CONTROL[idx + 1], p3 = PATH_CONTROL[Math.min(segs, idx + 2)];
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push([Math.max(0.02, Math.min(0.98, x)), Math.max(0.04, Math.min(0.96, y))]);
    }
    return pts;
  })();

  function pointAtProgress(prog, w, h) {
    const f = Math.max(0, Math.min(1, prog)) * (PATH_POINTS.length - 1);
    const i = Math.min(PATH_POINTS.length - 2, Math.floor(f)), t = f - i;
    return { x: (PATH_POINTS[i][0] * (1 - t) + PATH_POINTS[i + 1][0] * t) * w, y: (PATH_POINTS[i][1] * (1 - t) + PATH_POINTS[i + 1][1] * t) * h };
  }

  // 修复点常设指令（默认 priority）的顺序与节奏；栈道无数值效果不进候选
  const REPAIR_POINT_AUTO_ORDER = ['外墙', '主窑', '门', '烟囱', '粮仓'];
  const REPAIR_POINT_AUTO_EVERY_SEC = 60, REPAIR_POINT_AUTO_MAX = 2;

  const NIGHT_PROFILES = {
    default: { label: '现行标准', intervalMin: null, maxPerNight: null, rewardChance: null, resourceShare: null, selfRepairChance: 0, note: '现行分布：每 30 分钟抽一次，8% 命中奖励（70% 资源 / 30% 永久）。' },
    steady: { label: '稳守', intervalMin: 45, maxPerNight: 6, rewardChance: 0.06, resourceShare: 0.7, selfRepairChance: 0, note: '夜间少扰：每 45 分钟抽一次（事件更少），奖励概率 6%；坏事件仍按原幅度造成模块磨损（同时加本局 runWear 数值磨损与跨局外观档）。' },
    bold: { label: '猛进', intervalMin: 20, maxPerNight: 6, rewardChance: 0.20, resourceShare: 0.7, selfRepairChance: 0, note: '夜间多机缘：每 20 分钟抽一次且奖励概率 20%（上限每局仍最多 6 条）；坏事件次数随之增多但单次幅度不变。' },
    endure: { label: '苦熬', intervalMin: 30, maxPerNight: 6, rewardChance: 0, resourceShare: 0.7, selfRepairChance: 0.5, note: '夜间休整：不抽意外奖励（0%），每 30 分钟触发时 50% 概率自动休整外观（只降最高外观档模块的外观 1 档，不动本局 runWear 数值、不碰资源与难度）。' }
  };

  const C = { WEAR_TIERS, MODULES, STRONG_TYPES, STRATEGIES, ACTIONS, BASE_TOWERS, BRANCHES, DEFAULT_PARAMS, DEFAULT_FUSIONS, ARTIFACT_CATEGORY_NAMES, buildDefaultArtifacts, mulberry32, hashSeed, smoothstep, PATH_POINTS, pointAtProgress, NIGHT_PROFILES,
    REPAIR_POINT_AUTO_ORDER, REPAIR_POINT_AUTO_EVERY_SEC, REPAIR_POINT_AUTO_MAX };
  root.TDSimConst = C;
  if (typeof module === 'object' && module.exports) module.exports = C;
})(typeof self !== 'undefined' ? self : globalThis);
