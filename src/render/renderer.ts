import { Board, COLS, ROWS, Tile } from '../core/board';

// 直式 9:16 版面：場景 ~32%、手牌預留 ~10%、棋盤近全寬正方形 ~54%
export interface Layout {
  w: number; h: number;
  sceneH: number;
  handY: number; handH: number;
  boardX: number; boardY: number; boardSize: number; cell: number;
}

export const CANDY = [
  { name: '草莓粉', main: '#ff8fab', dark: '#e75480', light: '#ffd6e0' },
  { name: '薄荷綠', main: '#7fe0b2', dark: '#2fbf7f', light: '#d8f7e6' },
  { name: '檸檬黃', main: '#ffd93d', dark: '#e0a800', light: '#fff3b0' },
  { name: '藍莓藍', main: '#6ec6ff', dark: '#2f8fe0', light: '#d6efff' },
  { name: '葡萄紫', main: '#c39bff', dark: '#8b5cf6', light: '#eadcff' },
];

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; kind: 'heart' | 'star' | 'bubble'; size: number }
interface Projectile { x: number; y: number; tx: number; ty: number; t: number; dur: number; color: string }
interface FloatText { x: number; y: number; text: string; color: string; t: number }

export interface ViewState {
  board: Board;
  selected: { r: number; c: number } | null;
  hint: { a: { r: number; c: number }; b: { r: number; c: number } } | null;
  clearing: Set<string>;
  clearProgress: number; // 0..1
  dropProgress: number; // 0..1，1=定位
  swapAnim: { a: { r: number; c: number }; b: { r: number; c: number }; t: number } | null;
  bossHitAt: number;
  playerHurtAt: number;
  bossWeakColor: number;
}

export class Renderer {
  layout: Layout = { w: 0, h: 0, sceneH: 0, handY: 0, handH: 0, boardX: 0, boardY: 0, boardSize: 0, cell: 0 };
  private particles: Particle[] = [];
  private projectiles: Projectile[] = [];
  private texts: FloatText[] = [];

  constructor(private canvas: HTMLCanvasElement, private ctx: CanvasRenderingContext2D) {}

  /** 依容器尺寸與 DPR 設定畫布，鎖定 9:16 */
  resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const availW = window.innerWidth;
    const availH = window.innerHeight;
    let w = Math.min(availW, (availH * 9) / 16);
    let h = (w * 16) / 9;
    if (h > availH) { h = availH; w = (h * 9) / 16; }
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const boardSize = w * 0.96;
    const sceneH = h * 0.32;
    const handH = h * 0.10;
    this.layout = {
      w, h, sceneH,
      handY: sceneH, handH,
      boardX: (w - boardSize) / 2,
      boardY: sceneH + handH + h * 0.015,
      boardSize,
      cell: boardSize / COLS,
    };
  }

  cellCenter(r: number, c: number): { x: number; y: number } {
    const L = this.layout;
    return { x: L.boardX + (c + 0.5) * L.cell, y: L.boardY + (r + 0.5) * L.cell };
  }

  bossPos(): { x: number; y: number } {
    return { x: this.layout.w * 0.72, y: this.layout.sceneH * 0.58 };
  }
  partnerPos(): { x: number; y: number } {
    return { x: this.layout.w * 0.26, y: this.layout.sceneH * 0.62 };
  }

  /** 螢幕座標（CSS px，相對 canvas）→ 棋盤格 */
  cellAt(x: number, y: number): { r: number; c: number } | null {
    const L = this.layout;
    const c = Math.floor((x - L.boardX) / L.cell);
    const r = Math.floor((y - L.boardY) / L.cell);
    return r >= 0 && r < ROWS && c >= 0 && c < COLS ? { r, c } : null;
  }

  // ---- 戰鬥表現層（非同步，不鎖輸入）----
  launchBubble(fromR: number, fromC: number, color: number | null): void {
    const from = this.cellCenter(fromR, fromC);
    const boss = this.bossPos();
    this.projectiles.push({
      x: from.x, y: from.y,
      tx: boss.x + (Math.random() - 0.5) * 40,
      ty: boss.y + (Math.random() - 0.5) * 40,
      t: 0, dur: 0.45,
      color: color === null ? '#ffb3d9' : CANDY[color].main,
    });
  }

  burst(x: number, y: number, color: string, n = 10): void {
    const kinds: Particle['kind'][] = ['heart', 'star', 'bubble'];
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 130;
      this.particles.push({
        x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 60,
        life: 0, max: 0.6 + Math.random() * 0.5,
        color, kind: kinds[i % 3], size: 5 + Math.random() * 7,
      });
    }
  }

  floatText(x: number, y: number, text: string, color = '#e75480'): void {
    this.texts.push({ x, y, text, color, t: 0 });
  }

  private updateFx(dt: number): void {
    for (const p of this.projectiles) p.t += dt / p.dur;
    this.projectiles = this.projectiles.filter((p) => {
      if (p.t >= 1) { this.burst(p.tx, p.ty, p.color, 6); return false; }
      return true;
    });
    for (const p of this.particles) {
      p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 220 * dt;
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
    for (const t of this.texts) { t.t += dt; t.y -= 42 * dt; }
    this.texts = this.texts.filter((t) => t.t < 1.1);
  }

  draw(state: ViewState, now: number, dt: number): void {
    this.updateFx(dt);
    const { ctx } = this;
    const L = this.layout;
    // 背景：馬卡龍漸層＋魔法森林剪影
    const grad = ctx.createLinearGradient(0, 0, 0, L.h);
    grad.addColorStop(0, '#ffeef6');
    grad.addColorStop(0.35, '#e6f7ff');
    grad.addColorStop(1, '#fff7e0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, L.w, L.h);
    this.drawScene(state, now);
    this.drawHandReserve();
    this.drawBoard(state, now);
    this.drawFx();
  }

  private drawScene(state: ViewState, now: number): void {
    const { ctx } = this;
    const L = this.layout;
    // 遠山與糖果樹
    ctx.fillStyle = '#cdeffd';
    ctx.beginPath();
    ctx.ellipse(L.w * 0.2, L.sceneH, L.w * 0.45, L.sceneH * 0.35, 0, Math.PI, 0);
    ctx.ellipse(L.w * 0.85, L.sceneH, L.w * 0.4, L.sceneH * 0.3, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#b8ecc8';
    ctx.fillRect(0, L.sceneH - 14, L.w, 14);
    for (const [x, s, col] of [[0.08, 1, '#ffb3d9'], [0.92, 1.2, '#b3e5ff'], [0.5, 0.7, '#ffe29a']] as const) {
      const tx = L.w * x, ty = L.sceneH - 14;
      ctx.strokeStyle = '#c98a5e'; ctx.lineWidth = 5 * s;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx, ty - 34 * s); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(tx, ty - 48 * s, 20 * s, 0, Math.PI * 2); ctx.fill();
    }
    const bob = Math.sin(now / 450) * 4;
    const hurt = now - state.playerHurtAt < 350;
    const hit = now - state.bossHitAt < 300;
    this.drawPartner(this.partnerPos().x + (hurt ? -6 : 0), this.partnerPos().y + bob, hurt);
    this.drawBoss(this.bossPos().x + (hit ? 7 : 0), this.bossPos().y - bob * 0.6, hit, state.bossWeakColor);
  }

  private drawPartner(x: number, y: number, hurt: boolean): void {
    const { ctx } = this;
    const s = this.layout.w / 360;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    // 洋裝
    ctx.fillStyle = '#ff8fab';
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(26, 44); ctx.lineTo(-26, 44); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd6e0';
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(17, 44); ctx.lineTo(-17, 44); ctx.closePath(); ctx.fill();
    // 頭與頭髮
    ctx.fillStyle = '#ffe3d3';
    ctx.beginPath(); ctx.arc(0, -26, 21, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b8e6ff';
    ctx.beginPath(); ctx.arc(0, -32, 23, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-21, -14, 7, 18, 0.15, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(21, -14, 7, 18, -0.15, 0, Math.PI * 2); ctx.fill();
    // 蝴蝶結
    ctx.fillStyle = '#ff5c8a';
    ctx.beginPath(); ctx.ellipse(-9, -50, 9, 6, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(9, -50, 9, 6, 0.5, 0, Math.PI * 2); ctx.fill();
    // 眼睛與嘴
    ctx.fillStyle = '#4a3550';
    if (hurt) {
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('> <', 0, -22);
    } else {
      ctx.beginPath(); ctx.arc(-7, -26, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(7, -26, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#e75480'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, -19, 4, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,140,170,.55)';
    ctx.beginPath(); ctx.ellipse(-13, -19, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(13, -19, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
    // 魔法棒
    ctx.strokeStyle = '#c98a5e'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(18, 6); ctx.lineTo(38, -22); ctx.stroke();
    this.star(41, -27, 9, '#ffd93d');
    ctx.restore();
  }

  private drawBoss(x: number, y: number, hit: boolean, weakColor: number): void {
    const { ctx } = this;
    const s = this.layout.w / 300;
    ctx.save(); ctx.translate(x, y); ctx.scale(s * (hit ? 1.06 : 1), s * (hit ? 0.94 : 1));
    // 糖果史萊姆 Boss
    const body = ctx.createRadialGradient(-14, -24, 8, 0, 0, 58);
    body.addColorStop(0, '#e7d4ff'); body.addColorStop(1, '#a678f0');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-46, 42);
    ctx.bezierCurveTo(-52, -6, -34, -46, 0, -48);
    ctx.bezierCurveTo(34, -46, 52, -6, 46, 42);
    ctx.quadraticCurveTo(23, 32, 0, 42);
    ctx.quadraticCurveTo(-23, 32, -46, 42);
    ctx.fill();
    // 王冠
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath();
    ctx.moveTo(-18, -44); ctx.lineTo(-18, -62); ctx.lineTo(-6, -50); ctx.lineTo(0, -66);
    ctx.lineTo(7, -50); ctx.lineTo(18, -62); ctx.lineTo(18, -44); ctx.closePath(); ctx.fill();
    // 弱點寶石（額頭，顏色提示弱點）
    this.candyShape(0, -30, 11, weakColor);
    // 眼睛
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(-16, -6, 9, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(16, -6, 9, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a3550';
    if (hit) {
      ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('×', -16, -1); ctx.fillText('×', 16, -1);
    } else {
      ctx.beginPath(); ctx.arc(-16, -4, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(16, -4, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#6b4a8a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 14, 10, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
    ctx.fillStyle = 'rgba(255,140,200,.5)';
    ctx.beginPath(); ctx.ellipse(-30, 10, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(30, 10, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  private drawHandReserve(): void {
    const { ctx } = this;
    const L = this.layout;
    const cardW = L.w * 0.2, cardH = L.handH * 0.82;
    const y = L.handY + (L.handH - cardH) / 2;
    for (let i = 0; i < 3; i++) {
      const x = L.w / 2 + (i - 1) * (cardW + 10) - cardW / 2;
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.strokeStyle = 'rgba(231,84,128,.45)';
      ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5;
      this.roundRect(x, y, cardW, cardH, 10); ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(150,110,140,.8)';
      ctx.font = `${Math.max(10, L.w * 0.03)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('技能卡', x + cardW / 2, y + cardH / 2 - 2);
      ctx.fillText('（第2階段）', x + cardW / 2, y + cardH / 2 + L.w * 0.035);
    }
  }

  private drawBoard(state: ViewState, now: number): void {
    const { ctx } = this;
    const L = this.layout;
    ctx.fillStyle = 'rgba(255,255,255,.72)';
    this.roundRect(L.boardX - 6, L.boardY - 6, L.boardSize + 12, L.boardSize + 12, 18);
    ctx.fill();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const { x, y } = this.cellCenter(r, c);
        ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(255,214,224,.5)' : 'rgba(214,239,255,.5)';
        this.roundRect(x - L.cell / 2 + 2, y - L.cell / 2 + 2, L.cell - 4, L.cell - 4, 10);
        ctx.fill();
      }
    }
    const hintPulse = 1 + Math.sin(now / 220) * 0.08;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tile = state.board[r][c];
        let { x, y } = this.cellCenter(r, c);
        let scale = 1;
        if (state.swapAnim) {
          const { a, b, t } = state.swapAnim;
          if (r === a.r && c === a.c) { const p = this.cellCenter(b.r, b.c); x += (p.x - x) * t; y += (p.y - y) * t; }
          if (r === b.r && c === b.c) { const p = this.cellCenter(a.r, a.c); x += (p.x - x) * t; y += (p.y - y) * t; }
        }
        if (state.dropProgress < 1) y -= (1 - state.dropProgress) * L.cell * 0.9;
        if (state.clearing.has(`${r},${c}`)) scale = Math.max(0, 1 - state.clearProgress);
        const isHint = state.hint && ((state.hint.a.r === r && state.hint.a.c === c) || (state.hint.b.r === r && state.hint.b.c === c));
        if (isHint) scale *= hintPulse;
        if (state.selected && state.selected.r === r && state.selected.c === c) {
          ctx.strokeStyle = '#ff5c8a'; ctx.lineWidth = 3;
          this.roundRect(x - L.cell / 2 + 3, y - L.cell / 2 + 3, L.cell - 6, L.cell - 6, 12);
          ctx.stroke();
          scale *= 1.08;
        }
        if (scale > 0.01) this.drawTile(x, y, L.cell * 0.42 * scale, tile);
      }
    }
  }

  private drawTile(x: number, y: number, rad: number, tile: Tile): void {
    const { ctx } = this;
    if (tile.special === 'rainbow') {
      const cols = ['#ff8fab', '#ffd93d', '#7fe0b2', '#6ec6ff', '#c39bff'];
      cols.forEach((col, i) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.arc(x, y, rad, (i / cols.length) * Math.PI * 2, ((i + 1) / cols.length) * Math.PI * 2);
        ctx.closePath(); ctx.fill();
      });
      this.star(x, y, rad * 0.55, '#fff');
      return;
    }
    if (tile.color === null) return;
    this.candyShape(x, y, rad, tile.color);
    if (tile.special === 'stripeH' || tile.special === 'stripeV') {
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      for (const off of [-0.45, 0, 0.45]) {
        if (tile.special === 'stripeH') ctx.fillRect(x - rad, y + off * rad - rad * 0.11, rad * 2, rad * 0.22);
        else ctx.fillRect(x + off * rad - rad * 0.11, y - rad, rad * 0.22, rad * 2);
      }
      ctx.restore();
    } else if (tile.special === 'heart') {
      this.heart(x, y, rad * 0.62, '#ff2e7e');
      this.heart(x, y, rad * 0.4, '#ffb3d1');
    }
  }

  /** 依顏色畫不同形狀糖果（形狀＋顏色雙重區分） */
  private candyShape(x: number, y: number, rad: number, color: number): void {
    const { ctx } = this;
    const c = CANDY[color];
    ctx.save();
    ctx.shadowColor = 'rgba(120,80,120,.25)';
    ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
    ctx.fillStyle = c.main;
    ctx.strokeStyle = c.dark; ctx.lineWidth = Math.max(1.5, rad * 0.09);
    ctx.beginPath();
    if (color === 0) { // 草莓：愛心形
      this.heartPath(x, y, rad);
    } else if (color === 1) { // 薄荷：葉形
      ctx.ellipse(x, y, rad * 0.72, rad, 0.6, 0, Math.PI * 2);
    } else if (color === 2) { // 檸檬：橫橢圓
      ctx.ellipse(x, y, rad, rad * 0.74, -0.35, 0, Math.PI * 2);
    } else if (color === 3) { // 藍莓：圓
      ctx.arc(x, y, rad * 0.92, 0, Math.PI * 2);
    } else { // 葡萄：圓角菱形
      ctx.moveTo(x, y - rad);
      ctx.quadraticCurveTo(x + rad, y - rad * 0.2, x + rad * 0.78, y + rad * 0.55);
      ctx.quadraticCurveTo(x + rad * 0.3, y + rad, x, y + rad);
      ctx.quadraticCurveTo(x - rad * 0.3, y + rad, x - rad * 0.78, y + rad * 0.55);
      ctx.quadraticCurveTo(x - rad, y - rad * 0.2, x, y - rad);
    }
    ctx.fill(); ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath(); ctx.ellipse(x - rad * 0.34, y - rad * 0.42, rad * 0.26, rad * 0.15, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  private heartPath(x: number, y: number, s: number): void {
    const { ctx } = this;
    ctx.moveTo(x, y + s * 0.85);
    ctx.bezierCurveTo(x - s * 1.25, y + s * 0.1, x - s * 0.72, y - s * 0.95, x, y - s * 0.32);
    ctx.bezierCurveTo(x + s * 0.72, y - s * 0.95, x + s * 1.25, y + s * 0.1, x, y + s * 0.85);
  }
  private heart(x: number, y: number, s: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.beginPath(); this.heartPath(x, y, s); this.ctx.fill();
  }
  private star(x: number, y: number, rad: number, color: string): void {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? rad : rad * 0.45;
      const ang = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const px = x + Math.cos(ang) * r, py = y + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  }

  private drawFx(): void {
    const { ctx } = this;
    for (const p of this.projectiles) {
      const t = Math.min(1, p.t);
      const x = p.x + (p.tx - p.x) * t;
      const y = p.y + (p.ty - p.y) * t - Math.sin(t * Math.PI) * 60;
      ctx.fillStyle = p.color;
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.beginPath(); ctx.arc(x - 4, y - 5, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
      if (p.kind === 'heart') this.heart(p.x, p.y, p.size * 0.7, p.color);
      else if (p.kind === 'star') this.star(p.x, p.y, p.size, p.color);
      else {
        ctx.strokeStyle = p.color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.7, 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const t of this.texts) {
      ctx.globalAlpha = Math.max(0, 1 - t.t / 1.1);
      ctx.font = `bold ${Math.max(16, this.layout.w * 0.055)}px sans-serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
