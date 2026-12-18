import { describe, expect, it } from 'vitest';
import { Battle, LEVEL1 } from '../src/battle/battle';
import type { CascadeStep } from '../src/core/board';

function step(cascade: number, cells: { color: number | null; special?: string }[]): CascadeStep {
  return {
    cascade,
    cleared: cells.map((c, i) => ({
      r: 0, c: i, color: c.color,
      special: (c.special ?? 'none') as never,
    })),
    created: [],
    boardAfter: [],
  };
}

describe('Battle 血量制', () => {
  it('消除造成傷害，弱點顏色加倍，連鎖倍率上升', () => {
    const b = new Battle(LEVEL1);
    const weak = b.applyStep(step(1, [{ color: 0 }, { color: 0 }, { color: 0 }]));
    expect(weak.damage).toBe(60); // 3 * 10 * 2
    expect(weak.weakHits).toBe(3);
    const chain = b.applyStep(step(2, [{ color: 1 }, { color: 1 }, { color: 1 }]));
    expect(chain.damage).toBe(45); // 3 * 10 * 1.5
    expect(b.bossHp).toBe(LEVEL1.bossMaxHp - 105);
  });

  it('愛心炸彈觸發治療且不超過上限', () => {
    const b = new Battle(LEVEL1);
    b.playerHp = 50;
    const res = b.applyStep(step(1, [{ color: 2, special: 'heart' }]));
    expect(res.heal).toBe(LEVEL1.heartHeal);
    expect(b.playerHp).toBe(50 + LEVEL1.heartHeal);
    b.playerHp = LEVEL1.playerMaxHp - 5;
    b.applyStep(step(1, [{ color: 2, special: 'heart' }]));
    expect(b.playerHp).toBe(LEVEL1.playerMaxHp);
  });

  it('Boss 每隔固定步數攻擊玩家，無總步數限制', () => {
    const b = new Battle(LEVEL1);
    for (let i = 1; i < LEVEL1.bossAttackEvery; i++) {
      expect(b.onPlayerMove().bossAttacked).toBe(false);
    }
    const atk = b.onPlayerMove();
    expect(atk.bossAttacked).toBe(true);
    expect(atk.damageTaken).toBe(LEVEL1.bossDamage);
    expect(b.playerHp).toBe(LEVEL1.playerMaxHp - LEVEL1.bossDamage);
    expect(b.movesUntilBossAttack).toBe(LEVEL1.bossAttackEvery);
  });

  it('護盾抵擋 Boss 攻擊', () => {
    const b = new Battle(LEVEL1);
    b.shield = true;
    b.movesUntilBossAttack = 1;
    const atk = b.onPlayerMove();
    expect(atk.blocked).toBe(true);
    expect(b.playerHp).toBe(LEVEL1.playerMaxHp);
  });

  it('Boss HP 歸零獲勝、玩家 HP 歸零失敗', () => {
    const win = new Battle({ ...LEVEL1, bossMaxHp: 30 });
    win.applyStep(step(1, [{ color: 1 }, { color: 1 }, { color: 1 }]));
    expect(win.outcome).toBe('won');
    const lose = new Battle({ ...LEVEL1, playerMaxHp: 10, bossDamage: 12, bossAttackEvery: 1 });
    lose.onPlayerMove();
    expect(lose.outcome).toBe('lost');
  });
});
