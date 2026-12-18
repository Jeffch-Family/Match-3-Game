// 三消核心純邏輯：不碰畫面，輸出消除事件流給呈現層。
// 隨機可注入 seed，方便單元測試重現。

export const ROWS = 7;
export const COLS = 7;
export const COLORS = 5;

export type Special = 'none' | 'stripeH' | 'stripeV' | 'heart' | 'rainbow';

export interface Tile {
  /** 0..4 糖果顏色；彩虹星星為 null */
  color: number | null;
  special: Special;
}

export type Board = Tile[][];

export interface Cell {
  r: number;
  c: number;
}

export interface ClearedCell extends Cell {
  color: number | null;
  special: Special;
}

export interface CreatedSpecial extends Cell {
  color: number | null;
  special: Special;
}

export interface CascadeStep {
  /** 連鎖序號，從 1 起 */
  cascade: number;
  cleared: ClearedCell[];
  created: CreatedSpecial[];
  /** 本波結算（消除＋掉落補位）後的盤面快照 */
  boardAfter: Board;
}

export interface SwapResult {
  ok: boolean;
  board: Board;
  steps: CascadeStep[];
}

/** 可注入的隨機來源：回傳 [0,1) */
export type Rng = () => number;

/** mulberry32：小而穩定的 seeded RNG */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const key = (r: number, c: number) => r * COLS + c;
const inBoard = (r: number, c: number) => r >= 0 && r < ROWS && c >= 0 && c < COLS;

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((t) => ({ ...t })));
}

function randomColor(rng: Rng): number {
  return Math.floor(rng() * COLORS);
}

/** 生成無初始三消、且保證至少一步可走的盤面 */
export function createBoard(rng: Rng): Board {
  for (let attempt = 0; attempt < 200; attempt++) {
    const board: Board = [];
    for (let r = 0; r < ROWS; r++) {
      const row: Tile[] = [];
      for (let c = 0; c < COLS; c++) {
        let color = randomColor(rng);
        // 避免生成即三消：左二同色或上二同色就換色
        let guard = 0;
        while (
          guard++ < 20 &&
          ((c >= 2 && row[c - 1].color === color && row[c - 2].color === color) ||
            (r >= 2 && board[r - 1][c].color === color && board[r - 2][c].color === color))
        ) {
          color = randomColor(rng);
        }
        row.push({ color, special: 'none' });
      }
      board.push(row);
    }
    if (findMatches(board).length === 0 && findPossibleMove(board)) return board;
  }
  throw new Error('createBoard: failed to generate a playable board');
}

export interface MatchGroup {
  color: number;
  orientation: 'h' | 'v';
  cells: Cell[];
}

/** 偵測所有橫/直三消以上群組 */
export function findMatches(board: Board): MatchGroup[] {
  const groups: MatchGroup[] = [];
  for (let r = 0; r < ROWS; r++) {
    let c = 0;
    while (c < COLS) {
      const color = board[r][c].color;
      if (color === null) { c++; continue; }
      let end = c + 1;
      while (end < COLS && board[r][end].color === color) end++;
      if (end - c >= 3) {
        groups.push({ color, orientation: 'h', cells: range(c, end).map((cc) => ({ r, c: cc })) });
      }
      c = end;
    }
  }
  for (let c = 0; c < COLS; c++) {
    let r = 0;
    while (r < ROWS) {
      const color = board[r][c].color;
      if (color === null) { r++; continue; }
      let end = r + 1;
      while (end < ROWS && board[end][c].color === color) end++;
      if (end - r >= 3) {
        groups.push({ color, orientation: 'v', cells: range(r, end).map((rr) => ({ r: rr, c })) });
      }
      r = end;
    }
  }
  return groups;
}

function range(a: number, b: number): number[] {
  return Array.from({ length: b - a }, (_, i) => a + i);
}

/** 找一步可走的交換（提示用）；無路可走回傳 null */
export function findPossibleMove(board: Board): { a: Cell; b: Cell } | null {
  const dirs = [[0, 1], [1, 0]] as const;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c].special === 'rainbow') {
        if (c + 1 < COLS) return { a: { r, c }, b: { r, c: c + 1 } };
        if (r + 1 < ROWS) return { a: { r, c }, b: { r: r + 1, c } };
      }
      for (const [dr, dc] of dirs) {
        const r2 = r + dr, c2 = c + dc;
        if (!inBoard(r2, c2)) continue;
        swapTiles(board, r, c, r2, c2);
        const ok = findMatches(board).length > 0;
        swapTiles(board, r, c, r2, c2);
        if (ok) return { a: { r, c }, b: { r: r2, c: c2 } };
      }
    }
  }
  return null;
}

function swapTiles(board: Board, r1: number, c1: number, r2: number, c2: number): void {
  const tmp = board[r1][c1];
  board[r1][c1] = board[r2][c2];
  board[r2][c2] = tmp;
}

/**
 * 決定本波要合成的特殊寶石：
 * - L/T 型（同一格同時屬橫與直群組）→ 愛心炸彈（十字＋治療）
 * - 5 消直線 → 彩虹星星（清全場同色，交換觸發）
 * - 4 消直線 → 條紋糖果（橫消→清整列 stripeH；直消→清整行 stripeV）
 * 合成位置優先玩家剛交換到的格子，否則取群組中間。
 */
function planCreations(
  groups: MatchGroup[],
  preferred: Cell[],
): { created: CreatedSpecial[]; reserved: Set<number> } {
  const created: CreatedSpecial[] = [];
  const reserved = new Set<number>();
  const usedGroups = new Set<MatchGroup>();

  const pickCell = (cells: Cell[]): Cell => {
    for (const p of preferred) {
      const hit = cells.find((x) => x.r === p.r && x.c === p.c);
      if (hit && !reserved.has(key(hit.r, hit.c))) return hit;
    }
    const mid = cells[Math.floor(cells.length / 2)];
    if (!reserved.has(key(mid.r, mid.c))) return mid;
    return cells.find((x) => !reserved.has(key(x.r, x.c))) ?? mid;
  };

  // L/T：橫直群組交點
  for (const h of groups.filter((g) => g.orientation === 'h')) {
    for (const v of groups.filter((g) => g.orientation === 'v')) {
      if (h.color !== v.color) continue;
      const cross = h.cells.find((x) => v.cells.some((y) => y.r === x.r && y.c === x.c));
      if (cross && !reserved.has(key(cross.r, cross.c))) {
        created.push({ ...cross, color: h.color, special: 'heart' });
        reserved.add(key(cross.r, cross.c));
        usedGroups.add(h);
        usedGroups.add(v);
      }
    }
  }
  // 5 消 / 4 消
  for (const g of groups) {
    if (usedGroups.has(g)) continue;
    if (g.cells.length >= 5) {
      const at = pickCell(g.cells);
      created.push({ ...at, color: null, special: 'rainbow' });
      reserved.add(key(at.r, at.c));
    } else if (g.cells.length === 4) {
      const at = pickCell(g.cells);
      created.push({
        ...at,
        color: g.color,
        special: g.orientation === 'h' ? 'stripeH' : 'stripeV',
      });
      reserved.add(key(at.r, at.c));
    }
  }
  return { created, reserved };
}

/** 展開被清除特殊寶石的連帶效果（條紋整行/列、愛心十字），可連鎖觸發其他特殊 */
function expandSpecials(board: Board, cleared: Set<number>, reserved: Set<number>): void {
  const queue = [...cleared];
  const processed = new Set<number>();
  while (queue.length) {
    const k = queue.pop()!;
    if (processed.has(k)) continue;
    processed.add(k);
    const r = Math.floor(k / COLS), c = k % COLS;
    const tile = board[r][c];
    const add = (rr: number, cc: number) => {
      if (!inBoard(rr, cc)) return;
      const kk = key(rr, cc);
      if (reserved.has(kk) || cleared.has(kk)) return;
      cleared.add(kk);
      queue.push(kk);
    };
    if (tile.special === 'stripeH') for (let cc = 0; cc < COLS; cc++) add(r, cc);
    else if (tile.special === 'stripeV') for (let rr = 0; rr < ROWS; rr++) add(rr, c);
    else if (tile.special === 'heart') {
      for (let cc = 0; cc < COLS; cc++) add(r, cc);
      for (let rr = 0; rr < ROWS; rr++) add(rr, c);
    }
    // rainbow 只由交換觸發，被波及清除時不額外清場
  }
}

function applyGravity(board: Board, rng: Rng): void {
  for (let c = 0; c < COLS; c++) {
    const stack: Tile[] = [];
    for (let r = ROWS - 1; r >= 0; r--) {
      if (board[r][c].color !== null || board[r][c].special !== 'none') stack.push(board[r][c]);
    }
    // 上面以「已被清空格標記為 color=null 且 special=none」判斷空缺
    let write = ROWS - 1;
    for (const tile of stack) board[write--][c] = tile;
    while (write >= 0) board[write--][c] = { color: randomColor(rng), special: 'none' };
  }
}

const EMPTY: Tile = { color: null, special: 'none' };

/**
 * 結算盤面連鎖：反覆偵測消除→合成特殊→清除（含特殊連帶）→掉落補位，
 * 直到無三消。回傳每波事件與最終盤面（不修改傳入盤面）。
 */
export function resolveBoard(
  input: Board,
  rng: Rng,
  preferred: Cell[] = [],
  initialCleared: Cell[] = [],
): { board: Board; steps: CascadeStep[] } {
  const board = cloneBoard(input);
  const steps: CascadeStep[] = [];
  let pendingInitial = initialCleared;
  let cascade = 0;

  for (;;) {
    const groups = findMatches(board);
    if (groups.length === 0 && pendingInitial.length === 0) break;
    cascade++;

    const { created, reserved } =
      pendingInitial.length > 0
        ? { created: [] as CreatedSpecial[], reserved: new Set<number>() }
        : planCreations(groups, cascade === 1 ? preferred : []);

    const clearedSet = new Set<number>();
    for (const g of groups) for (const cell of g.cells) {
      const k = key(cell.r, cell.c);
      if (!reserved.has(k)) clearedSet.add(k);
    }
    for (const cell of pendingInitial) {
      const k = key(cell.r, cell.c);
      if (!reserved.has(k)) clearedSet.add(k);
    }
    pendingInitial = [];
    expandSpecials(board, clearedSet, reserved);

    const cleared: ClearedCell[] = [...clearedSet].map((k) => {
      const r = Math.floor(k / COLS), c = k % COLS;
      return { r, c, color: board[r][c].color, special: board[r][c].special };
    });

    for (const k of clearedSet) board[Math.floor(k / COLS)][k % COLS] = { ...EMPTY };
    for (const cr of created) board[cr.r][cr.c] = { color: cr.color, special: cr.special };
    applyGravity(board, rng);

    steps.push({ cascade, cleared, created, boardAfter: cloneBoard(board) });
    if (cascade > 50) break; // 安全上限，避免異常無限連鎖
  }
  return { board, steps };
}

/** 無路可走時洗牌：保留特殊寶石位置，只重排一般寶石顏色直到可玩 */
export function shuffleBoard(input: Board, rng: Rng): Board {
  for (let attempt = 0; attempt < 200; attempt++) {
    const board = cloneBoard(input);
    const colors: number[] = [];
    for (const row of board) for (const t of row) if (t.color !== null) colors.push(t.color);
    for (let i = colors.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [colors[i], colors[j]] = [colors[j], colors[i]];
    }
    let idx = 0;
    for (const row of board) for (const t of row) if (t.color !== null) t.color = colors[idx++];
    if (findMatches(board).length === 0 && findPossibleMove(board)) return board;
  }
  return createBoard(rng);
}

/**
 * 嘗試交換相鄰兩格：
 * - 任一格是彩虹星星 → 清除全場與另一格同色的寶石（彩虹＋彩虹清全場）
 * - 交換後形成三消 → 結算連鎖
 * - 否則無效，盤面不變
 * 結算後若無路可走，自動洗牌（洗牌結果併入最終盤面）。
 */
export function trySwap(input: Board, a: Cell, b: Cell, rng: Rng): SwapResult {
  const adjacent = Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
  if (!adjacent || !inBoard(a.r, a.c) || !inBoard(b.r, b.c)) {
    return { ok: false, board: cloneBoard(input), steps: [] };
  }
  const board = cloneBoard(input);
  const ta = board[a.r][a.c];
  const tb = board[b.r][b.c];

  if (ta.special === 'rainbow' || tb.special === 'rainbow') {
    const targetColor = ta.special === 'rainbow' ? tb.color : ta.color;
    const initial: Cell[] = [a, b];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (targetColor === null || board[r][c].color === targetColor) initial.push({ r, c });
      }
    }
    const { board: after, steps } = resolveBoard(board, rng, [], initial);
    return { ok: true, board: ensurePlayable(after, rng), steps };
  }

  swapTiles(board, a.r, a.c, b.r, b.c);
  if (findMatches(board).length === 0) {
    return { ok: false, board: cloneBoard(input), steps: [] };
  }
  const { board: after, steps } = resolveBoard(board, rng, [a, b]);
  return { ok: true, board: ensurePlayable(after, rng), steps };
}

function ensurePlayable(board: Board, rng: Rng): Board {
  return findPossibleMove(board) ? board : shuffleBoard(board, rng);
}
