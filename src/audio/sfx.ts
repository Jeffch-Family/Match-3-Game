// Web Audio 合成音效：泡泡、風鈴、Q 彈。首次觸控 resume 解鎖。
export class Sfx {
  private ctx: AudioContext | null = null;
  enabled = true;

  /** 必須在玩家手勢（pointerdown）中呼叫 */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number): void {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  swap(): void { this.tone(520, 0.08, 'sine', 0.08, 700); }
  invalid(): void { this.tone(220, 0.12, 'sine', 0.06, 180); }
  /** 連鎖越高音高越高 */
  pop(cascade: number): void {
    const base = 660 * Math.pow(1.12, cascade - 1);
    this.tone(base, 0.14, 'sine', 0.12, base * 1.6);
    this.tone(base * 2, 0.1, 'triangle', 0.05);
  }
  special(): void {
    [880, 1174, 1568].forEach((f, i) => setTimeout(() => this.tone(f, 0.16, 'triangle', 0.09), i * 60));
  }
  hit(): void { this.tone(340, 0.1, 'triangle', 0.08, 240); }
  hurt(): void { this.tone(196, 0.22, 'sine', 0.12, 130); }
  heal(): void { this.tone(784, 0.25, 'sine', 0.08, 1174); }
  win(): void {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'triangle', 0.1), i * 130));
  }
  lose(): void {
    [392, 330, 262].forEach((f, i) => setTimeout(() => this.tone(f, 0.35, 'sine', 0.09), i * 180));
  }
}
