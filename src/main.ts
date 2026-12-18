import {
  Board, Cell, cloneBoard, createBoard, findPossibleMove, seededRng, trySwap,
} from './core/board';
import { Battle, LEVEL1 } from './battle/battle';
import { CANDY, Renderer, ViewState } from './render/renderer';
import { Sfx } from './audio/sfx';

// 動畫兩軌：
// 軌道 A 盤面佇列（async 依序播放，結算期間鎖輸入）：交換→消除→掉落→連鎖
// 軌道 B 戰鬥表現層（Renderer 內粒子/泡泡/跳字，rAF 非同步，不鎖輸入）

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const renderer = new Renderer(canvas, ctx);
const sfx = new Sfx();

const ui = document.getElementById('ui')!;
const playerBar = document.getElementById('player-bar')!;
const bossBar = document.getElementById('boss-bar')!;
const playerFill = document.getElementById('player-fill')!;
const bossFill = document.getElementById('boss-fill')!;
const playerLabel = document.getElementById('player-label')!;
const bossLabel = document.getElementById('boss-label')!;
const countdown = document.getElementById('boss-countdown')!;
const weakTip = document.getElementById('weak-tip')!;
const result = document.getElementById('result')!;
const resultTitle = document.getElementById('result-title')!;
const resultText = document.getElementById('result-text')!;

let rng = seededRng(Date.now() % 2147483647);
let board: Board = createBoard(rng);
let battle = new Battle(LEVEL1);
let locked = false; // 軌道 A 結算期間鎖輸入
let selected: Cell | null = null;
let hint: { a: Cell; b: Cell } | null = null;
let idleSince = performance.now();
let totalMoves = 0;
let maxCascade = 0;

const view: ViewState = {
  board,
  selected: null,
  hint: null,
  clearing: new Set(),
  clearProgress: 0,
  dropProgress: 1,
  swapAnim: null,
  bossHitAt: -9999,
  playerHurtAt: -9999,
  bossWeakColor: LEVEL1.bossWeakColor,
};

function layoutUi(): void {
  renderer.resize();
  const L = renderer.layout;
  const rect = canvas.getBoundingClientRect();
  const appRect = document.getElementById('app')!.getBoundingClientRect();
  ui.style.left = `${rect.left - appRect.left}px`;
  ui.style.top = `${rect.top - appRect.top}px`;
  ui.style.width = `${L.w}px`;
  ui.style.height = `${L.h}px`;
  const barW = L.w * 0.38;
  playerBar.style.left = `${L.w * 0.04}px`;
  playerBar.style.top = `${L.h * 0.012}px`;
  playerBar.style.width = `${barW}px`;
  bossBar.style.right = `${L.w * 0.04}px`;
  bossBar.style.top = `${L.h * 0.012}px`;
  bossBar.style.width = `${barW}px`;
  countdown.style.left = `${L.w * 0.72}px`;
  countdown.style.top = `${L.sceneH * 0.86}px`;
  weakTip.style.left = `${L.w * 0.72}px`;
  weakTip.style.top = `${L.h * 0.055}px`;
  weakTip.textContent = `弱點：${CANDY[LEVEL1.bossWeakColor].name} ×2`;
}

function syncUi(): void {
  playerFill.style.width = `${(battle.playerHp / LEVEL1.playerMaxHp) * 100}%`;
  bossFill.style.width = `${(battle.bossHp / LEVEL1.bossMaxHp) * 100}%`;
  playerLabel.textContent = `夥伴 HP ${battle.playerHp}/${LEVEL1.playerMaxHp}`;
  bossLabel.textContent = `糖果史萊姆王 HP ${battle.bossHp}/${LEVEL1.bossMaxHp}`;
  countdown.textContent = battle.outcome === 'playing'
    ? `Boss ${battle.movesUntilBossAttack} 步後攻擊`
    : '';
  countdown.classList.toggle('danger', battle.movesUntilBossAttack === 1 && battle.outcome === 'playing');
}

const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));

async function animateSwap(a: Cell, b: Cell, back = false): Promise<void> {
  const dur = 150;
  const start = performance.now();
  view.swapAnim = { a, b, t: 0 };
  while (performance.now() - start < dur) {
    const t = (performance.now() - start) / dur;
    view.swapAnim.t = back ? 1 - t : t;
    await sleep(16);
  }
  view.swapAnim = null;
}

/** 軌道 A：依序播放每波連鎖；軌道 B 在消除當下非同步發射泡泡 */
async function playSteps(steps: ReturnType<typeof trySwap>['steps'], boardBefore: Board): Promise<void> {
  let current = boardBefore;
  for (const step of steps) {
    maxCascade = Math.max(maxCascade, step.cascade);
    view.board = current;
    // 消除當下：發射泡泡（非同步，不等它飛完）＋傷害結算跳字
    const dmg = battle.applyStep(step);
    const launch = step.cleared.slice(0, 7);
    for (const cell of launch) renderer.launchBubble(cell.r, cell.c, cell.color);
    for (const cell of step.cleared) {
      const p = renderer.cellCenter(cell.r, cell.c);
      renderer.burst(p.x, p.y, cell.color === null ? '#ffb3d9' : CANDY[cell.color].main, 4);
    }
    if (step.created.length) sfx.special();
    sfx.pop(step.cascade);
    setTimeout(() => {
      view.bossHitAt = performance.now();
      sfx.hit();
      const bp = renderer.bossPos();
      renderer.floatText(bp.x, bp.y - renderer.layout.h * 0.09,
        step.cascade > 1 ? `${step.cascade}連鎖 -${dmg.damage}` : `-${dmg.damage}`,
        dmg.weakHits > 0 ? '#ff2e7e' : '#8b5cf6');
      if (dmg.heal > 0) {
        const pp = renderer.partnerPos();
        renderer.floatText(pp.x, pp.y - renderer.layout.h * 0.09, `+${dmg.heal} HP`, '#2fbf7f');
        sfx.heal();
      }
      syncUi();
    }, 420);
    // 盤面消除動畫（不等泡泡）
    view.clearing = new Set(step.cleared.map((c) => `${c.r},${c.c}`));
    const clearStart = performance.now();
    while (performance.now() - clearStart < 230) {
      view.clearProgress = (performance.now() - clearStart) / 230;
      await sleep(16);
    }
    view.clearing = new Set();
    view.clearProgress = 0;
    // 掉落動畫
    current = step.boardAfter;
    view.board = current;
    const dropStart = performance.now();
    while (performance.now() - dropStart < 230) {
      view.dropProgress = (performance.now() - dropStart) / 230;
      await sleep(16);
    }
    view.dropProgress = 1;
    syncUi();
    if (battle.outcome !== 'playing') break;
  }
  board = current;
  view.board = board;
}

async function doSwap(a: Cell, b: Cell): Promise<void> {
  if (locked || battle.outcome !== 'playing') return;
  locked = true;
  hint = null;
  view.hint = null;
  selected = null;
  view.selected = null;
  const before = board;
  const res = trySwap(board, a, b, rng);
  sfx.swap();
  await animateSwap(a, b);
  if (!res.ok) {
    sfx.invalid();
    await animateSwap(a, b, true);
    locked = false;
    idleSince = performance.now();
    return;
  }
  totalMoves++;
  // 以交換後、結算前的盤面作為第一波消除動畫起點
  const swapped = cloneBoard(before);
  const tmp = swapped[a.r][a.c];
  swapped[a.r][a.c] = swapped[b.r][b.c];
  swapped[b.r][b.c] = tmp;
  await playSteps(res.steps, swapped);
  board = res.board;
  view.board = board;
  // Boss 蓄力攻擊（血量制）
  if (battle.outcome === 'playing') {
    const atk = battle.onPlayerMove();
    if (atk.bossAttacked) {
      view.playerHurtAt = performance.now();
      sfx.hurt();
      const pp = renderer.partnerPos();
      renderer.floatText(pp.x, pp.y - renderer.layout.h * 0.09,
        atk.blocked ? '護盾抵擋！' : `-${atk.damageTaken}`, '#e03131');
      renderer.burst(pp.x, pp.y, '#c39bff', 12);
      if (navigator.vibrate) navigator.vibrate(60);
    }
  }
  syncUi();
  idleSince = performance.now();
  locked = false;
  if (battle.outcome !== 'playing') showResult();
}

function showResult(): void {
  const won = battle.outcome === 'won';
  resultTitle.textContent = won ? '🎉 勝利！' : '💤 夥伴累倒了';
  resultText.textContent = won
    ? `打倒糖果史萊姆王！用了 ${totalMoves} 步，最高 ${maxCascade} 連鎖，夥伴還剩 ${battle.playerHp} HP。`
    : `史萊姆王還剩 ${battle.bossHp} HP。休息一下，消${CANDY[LEVEL1.bossWeakColor].name}打弱點、合成愛心炸彈治療，再挑戰一次！`;
  result.classList.add('show');
  if (won) sfx.win(); else sfx.lose();
}

function restart(): void {
  rng = seededRng(Date.now() % 2147483647);
  board = createBoard(rng);
  battle = new Battle(LEVEL1);
  totalMoves = 0;
  maxCascade = 0;
  locked = false;
  selected = null;
  hint = null;
  view.board = board;
  view.selected = null;
  view.hint = null;
  view.clearing = new Set();
  view.dropProgress = 1;
  result.classList.remove('show');
  idleSince = performance.now();
  syncUi();
}
document.getElementById('again')!.addEventListener('click', restart);

// ---- 輸入：PointerEvent 拖曳＋點選，touch-action:none 在 CSS ----
let dragStart: { x: number; y: number; cell: Cell } | null = null;

canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock(); // 首次觸控解鎖 Web Audio
  if (locked || battle.outcome !== 'playing') return;
  const rect = canvas.getBoundingClientRect();
  const cell = renderer.cellAt(e.clientX - rect.left, e.clientY - rect.top);
  if (!cell) return;
  canvas.setPointerCapture(e.pointerId);
  if (selected && Math.abs(selected.r - cell.r) + Math.abs(selected.c - cell.c) === 1) {
    const from = selected;
    dragStart = null;
    void doSwap(from, cell);
    return;
  }
  selected = cell;
  view.selected = cell;
  dragStart = { x: e.clientX, y: e.clientY, cell };
  idleSince = performance.now();
});

canvas.addEventListener('pointermove', (e) => {
  if (!dragStart || locked) return;
  const dx = e.clientX - dragStart.x;
  const dy = e.clientY - dragStart.y;
  const threshold = renderer.layout.cell * 0.35;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
  const dir = Math.abs(dx) > Math.abs(dy)
    ? { r: 0, c: Math.sign(dx) }
    : { r: Math.sign(dy), c: 0 };
  const target = { r: dragStart.cell.r + dir.r, c: dragStart.cell.c + dir.c };
  const from = dragStart.cell;
  dragStart = null;
  if (target.r >= 0 && target.r < 7 && target.c >= 0 && target.c < 7) {
    void doSwap(from, target);
  }
});

canvas.addEventListener('pointerup', () => { dragStart = null; });
canvas.addEventListener('pointercancel', () => { dragStart = null; });

// ---- 主迴圈（軌道 B 與畫面刷新）----
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!locked && battle.outcome === 'playing' && now - idleSince > 5000 && !hint) {
    hint = findPossibleMove(board);
    view.hint = hint;
  }
  renderer.draw(view, now, dt);
  requestAnimationFrame(frame);
}

window.addEventListener('resize', layoutUi);
layoutUi();
syncUi();
requestAnimationFrame(frame);
