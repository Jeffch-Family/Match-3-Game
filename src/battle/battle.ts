import type { CascadeStep } from '../core/board';

// 血量制戰鬥：玩家 HP vs Boss HP，無總步數限制。
// Boss 每隔固定步數攻擊玩家；步數只作蓄力計數。
export interface BattleConfig {
  playerMaxHp: number;
  bossMaxHp: number;
  /** Boss 弱點顏色（0..4），消該色傷害加倍 */
  bossWeakColor: number;
  /** Boss 每幾步攻擊一次 */
  bossAttackEvery: number;
  bossDamage: number;
  /** 每顆寶石基礎傷害 */
  damagePerTile: number;
  /** 愛心炸彈觸發時治療量 */
  heartHeal: number;
}

export const LEVEL1: BattleConfig = {
  playerMaxHp: 100,
  bossMaxHp: 900,
  bossWeakColor: 0, // 草莓粉
  bossAttackEvery: 4,
  bossDamage: 12,
  damagePerTile: 10,
  heartHeal: 25,
};

export type BattleOutcome = 'playing' | 'won' | 'lost';

export interface StepDamage {
  cascade: number;
  damage: number;
  heal: number;
  weakHits: number;
}

export class Battle {
  playerHp: number;
  bossHp: number;
  /** 距 Boss 下次攻擊還剩幾步 */
  movesUntilBossAttack: number;
  /** 護盾：抵擋下一次 Boss 攻擊（第 2 階段卡牌用，MVP 預留） */
  shield = false;
  outcome: BattleOutcome = 'playing';

  constructor(readonly config: BattleConfig = LEVEL1) {
    this.playerHp = config.playerMaxHp;
    this.bossHp = config.bossMaxHp;
    this.movesUntilBossAttack = config.bossAttackEvery;
  }

  /** 依一波連鎖消除計算傷害/治療並套用；回傳明細供跳字 */
  applyStep(step: CascadeStep): StepDamage {
    const mult = 1 + 0.5 * (step.cascade - 1); // 連鎖倍率
    let damage = 0;
    let weakHits = 0;
    let heal = 0;
    for (const cell of step.cleared) {
      if (cell.color === null) continue;
      let d = this.config.damagePerTile * mult;
      if (cell.color === this.config.bossWeakColor) {
        d *= 2;
        weakHits++;
      }
      damage += d;
      if (cell.special === 'heart') heal += this.config.heartHeal;
    }
    damage = Math.round(damage);
    this.bossHp = Math.max(0, this.bossHp - damage);
    if (heal > 0) this.playerHp = Math.min(this.config.playerMaxHp, this.playerHp + heal);
    if (this.bossHp <= 0) this.outcome = 'won';
    return { cascade: step.cascade, damage, heal, weakHits };
  }

  /**
   * 玩家完成一步（有效交換）後呼叫。
   * 回傳 Boss 是否發動攻擊與實際扣血（護盾抵擋時為 0）。
   */
  onPlayerMove(): { bossAttacked: boolean; damageTaken: number; blocked: boolean } {
    if (this.outcome !== 'playing') return { bossAttacked: false, damageTaken: 0, blocked: false };
    this.movesUntilBossAttack--;
    if (this.movesUntilBossAttack > 0) return { bossAttacked: false, damageTaken: 0, blocked: false };
    this.movesUntilBossAttack = this.config.bossAttackEvery;
    if (this.shield) {
      this.shield = false;
      return { bossAttacked: true, damageTaken: 0, blocked: true };
    }
    const dmg = this.config.bossDamage;
    this.playerHp = Math.max(0, this.playerHp - dmg);
    if (this.playerHp <= 0) this.outcome = 'lost';
    return { bossAttacked: true, damageTaken: dmg, blocked: false };
  }
}
