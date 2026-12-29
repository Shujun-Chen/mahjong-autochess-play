/* 阶段二指令层纯逻辑模块：三张实验卡（只包装 game 实例方法，不改原型与核心战斗规则） */
(function (root) {
  'use strict';
  if (!root.TDSimConst && typeof require === 'function') require('./sim-const.js');
  if ((!root.TDSimGame || typeof root.TDSimGame.prototype.runAutoDecision !== 'function') && typeof require === 'function') require('./sim-actions.js');
  const C = root.TDSimConst;
  if (!C) throw new Error('TDSimConst must be available before sim-orders.js');

  const DEFAULT_ORDER_CONFIG = Object.freeze({
    enabled: Object.freeze({ earlyGreedy: false, strongReserve: false, upgradeBeforeRepair: false }),
    strongReserveSeconds: 10,
  });

  const CARDS = [
    {
      id: 'earlyGreedy',
      label: '单次指令：尽早换到贪',
      oneShot: true,
      hidden: false,
      description: '启用后：无待修塌档且有储备时切换策略到贪一次；切换后跨收工沿用该姿态（与手动换策略一致），可点重置本卡复位。',
    },
    {
      id: 'strongReserve',
      label: '条件实验：强怪临近保留储备',
      oneShot: false,
      hidden: false,
      description: '对照实验（跨档无一致收益）：强怪预告进入阈值秒数时保留储备不出手；默认关闭，仅作实验对照。',
    },
    {
      id: 'upgradeBeforeRepair',
      label: '实验规则：塌档时先精升',
      oneShot: false,
      hidden: true,
      deprecated: true,
      description: '已证伪停用（实测保守受创显著恶化）：面板不再提供，历史存档中的开启会被强制关闭。',
    },
  ];
  const DEPRECATED_C3_MSG = '已证伪停用：自动指令不再执行此卡';

  function clampSeconds(v, fallback) {
    if (typeof v !== 'number' || !isFinite(v)) return fallback;
    return Math.max(0, Math.min(60, v));
  }

  function copyTrigger(t) {
    return t ? { runNumber: t.runNumber, timeGame: t.timeGame } : null;
  }

  class Orders {
    constructor(game, opts = {}) {
      if (!game) throw new Error('game is required');
      if (game._simOrdersInstance || (game.orders && game.orders._isOrdersInstance)) {
        throw new Error('Orders already installed on this game');
      }
      opts = opts || {};
      this.game = game;
      this._isOrdersInstance = true;
      this._lastHoldWindowKey = null;
      this._inAutoDecision = false;
      this._card3Decided = false;
      this._card3Counted = false;

      const optEnabled = opts.enabled && typeof opts.enabled === 'object' ? opts.enabled : {};
      this.strongReserveSeconds = clampSeconds(opts.strongReserveSeconds, DEFAULT_ORDER_CONFIG.strongReserveSeconds);
      this.cards = {};
      for (const meta of CARDS) {
        const en = typeof optEnabled[meta.id] === 'boolean' ? optEnabled[meta.id] : DEFAULT_ORDER_CONFIG.enabled[meta.id];
        this.cards[meta.id] = {
          enabled: en,
          completed: false,
          triggerCount: 0,
          holdCount: 0,
          lastTrigger: null,
          lastResult: '未触发',
        };
      }
      this.cards.upgradeBeforeRepair.enabled = false;

      Object.defineProperty(game, '_simOrdersInstance', { value: this, enumerable: false, configurable: false });
      game.orders = this;
      this._install();
    }

    _install() {
      const g = this.game, self = this;
      const origRunAutoDecision = g.runAutoDecision.bind(g);
      const origRuleDecision = g.ruleDecision.bind(g);
      const origDoOperation = g.doOperation.bind(g);

      g.runAutoDecision = function () {
        const c1 = self.cards.earlyGreedy;
        const c2 = self.cards.strongReserve;
        try {
          if (c1.enabled) {
            if (g.autoPilot && g.strategy === '贪') {
              if (!c1.completed) c1.completed = true;
              c1.lastResult = '已满足：当前已是贪（未耗储备）';
            } else if (!c1.completed && g.autoPilot && g.strategy !== '贪' && g.reserve >= 1 && !g._autoRepairTarget()) {
              const r = g.doOperation('换策略', { strategy: '贪' }, false);
              if (r && r.ok) {
                c1.completed = true;
                c1.triggerCount += 1;
                c1.lastTrigger = { runNumber: g.runNumber, timeGame: g.timeGame };
                c1.lastResult = '已切换策略到贪（耗 1 储备）';
                return r;
              }
              c1.lastResult = '切换失败：' + ((r && r.reason) || '未知');
            } else if (!c1.completed) {
              c1.lastResult = '等待：存在待修塌档或条件未满足';
            }
          }

          if (c2.enabled && g.autoPilot && g.reserve >= 1) {
            const prev = g.nextStrongPreview();
            if (prev && prev.inSeconds <= self.strongReserveSeconds) {
              const key = g.runNumber + ':' + g.cycleIndex;
              if (self._lastHoldWindowKey !== key) {
                self._lastHoldWindowKey = key;
                c2.holdCount += 1;
                c2.lastTrigger = { runNumber: g.runNumber, timeGame: g.timeGame };
              }
              c2.lastResult = '保留储备至强怪窗口（剩 ' + prev.inSeconds.toFixed(1) + ' 秒）';
              return null;
            }
          }

          self._inAutoDecision = true;
          self._card3Decided = false;
          self._card3Counted = false;
          try {
            return origRunAutoDecision();
          } finally {
            self._inAutoDecision = false;
            self._card3Decided = false;
            self._card3Counted = false;
          }
        } finally {
          self._inAutoDecision = false;
          self._card3Decided = false;
          self._card3Counted = false;
        }
      };

      g.ruleDecision = function (strategy) {
        const c3 = self.cards.upgradeBeforeRepair;
        if (!self._inAutoDecision || !c3.enabled) return origRuleDecision(strategy);
        const d = origRuleDecision(strategy);
        if (d && d.action === '修窑') {
          // _pickUpgradeTarget 内部已筛选 level < maxTowerLevel 且 gold >= upgradeCost(t) 的塔，无可负担塔时返回 null
          const t = g._pickUpgradeTarget();
          if (t) {
            self._card3Decided = true;
            return { action: '升塔', opts: { towerId: t.id } };
          }
        }
        return d;
      };

      g.doOperation = function (action, opts, byManual) {
        const r = origDoOperation(action, opts, byManual);
        if (r && r.ok && self._inAutoDecision && self._card3Decided && !self._card3Counted && action === '升塔') {
          const c3 = self.cards.upgradeBeforeRepair;
          c3.triggerCount += 1;
          c3.lastTrigger = { runNumber: g.runNumber, timeGame: g.timeGame };
          c3.lastResult = '塌档时先执行了精升（耗 1 储备）';
          self._card3Counted = true;
        }
        return r;
      };
    }

    setEnabled(id, on) {
      if (!Object.prototype.hasOwnProperty.call(this.cards, id)) return false;
      if (id === 'upgradeBeforeRepair' && on) {
        this.cards[id].enabled = false;
        this.cards[id].lastResult = DEPRECATED_C3_MSG;
        return false;
      }
      this.cards[id].enabled = !!on;
      return true;
    }

    resetCard(id) {
      if (!Object.prototype.hasOwnProperty.call(this.cards, id)) return false;
      const c = this.cards[id];
      c.completed = false;
      c.triggerCount = 0;
      c.holdCount = 0;
      c.lastTrigger = null;
      c.lastResult = '已重置';
      if (id === 'strongReserve') this._lastHoldWindowKey = null;
      return true;
    }

    config() {
      return {
        enabled: {
          earlyGreedy: this.cards.earlyGreedy.enabled,
          strongReserve: this.cards.strongReserve.enabled,
          upgradeBeforeRepair: this.cards.upgradeBeforeRepair.enabled,
        },
        strongReserveSeconds: this.strongReserveSeconds,
      };
    }

    applyConfig(cfg) {
      if (cfg && typeof cfg === 'object') {
        if (cfg.enabled && typeof cfg.enabled === 'object') {
          for (const meta of CARDS) {
            if (typeof cfg.enabled[meta.id] === 'boolean') this.cards[meta.id].enabled = cfg.enabled[meta.id];
          }
        }
        if (this.cards.upgradeBeforeRepair.enabled) {
          this.cards.upgradeBeforeRepair.enabled = false;
          this.cards.upgradeBeforeRepair.lastResult = DEPRECATED_C3_MSG;
        }
        if (cfg.strongReserveSeconds !== undefined) {
          this.strongReserveSeconds = clampSeconds(cfg.strongReserveSeconds, this.strongReserveSeconds);
        }
      }
      return this.config();
    }

    cardStates() {
      return CARDS.map(meta => {
        const c = this.cards[meta.id];
        return {
          id: meta.id,
          label: meta.label,
          description: meta.description,
          oneShot: meta.oneShot,
          hidden: !!meta.hidden,
          deprecated: !!meta.deprecated,
          enabled: c.enabled,
          completed: c.completed,
          triggerCount: c.triggerCount,
          holdCount: c.holdCount,
          lastTrigger: copyTrigger(c.lastTrigger),
          lastResult: c.lastResult,
        };
      });
    }
  }

  const T = { Orders, CARDS, DEFAULT_ORDER_CONFIG };
  root.TDSimOrders = T;
  if (typeof module === 'object' && module.exports) module.exports = T;
})(typeof self !== 'undefined' ? self : globalThis);
