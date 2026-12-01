// 原創合成音效（WebAudio）。日後可將 play() 內換成音檔，介面不變。
type Sfx = 'scan' | 'ok' | 'err' | 'pa' | 'click' | 'coin' | 'star' | 'takeoff' | 'warn' | 'pop';
class AudioMan {
  ctx: AudioContext | null = null;
  sfxOn = true; ambOn = true;
  amb: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  master: GainNode | null = null;
  ensure() {
    if (!this.ctx) {
      try {
        const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
        this.ctx = new AC();
        this.master = this.ctx!.createGain(); this.master.gain.value = 0.6; this.master.connect(this.ctx!.destination);
      } catch { return null; }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.2, slide?: number) {
    const c = this.ctx!; const o = c.createOscillator(); const g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, c.currentTime + start);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, c.currentTime + start + dur);
    g.gain.setValueAtTime(0.0001, c.currentTime + start);
    g.gain.exponentialRampToValueAtTime(vol, c.currentTime + start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
    o.connect(g); g.connect(this.master!); o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05);
  }
  play(s: Sfx) {
    if (!this.sfxOn) return; const c = this.ensure(); if (!c) return;
    switch (s) {
      case 'scan': this.tone(1760, 0, 0.09, 'square', 0.06); this.tone(2350, 0.1, 0.12, 'square', 0.06); break;
      case 'ok': this.tone(784, 0, 0.12, 'triangle', 0.18); this.tone(1047, 0.09, 0.12, 'triangle', 0.18); this.tone(1319, 0.18, 0.22, 'triangle', 0.16); break;
      case 'err': this.tone(220, 0, 0.18, 'sawtooth', 0.08); this.tone(185, 0.16, 0.25, 'sawtooth', 0.08); break;
      case 'pa': [659, 523, 587, 392].forEach((f, i) => this.tone(f, i * 0.32, 0.6, 'sine', 0.16)); break;
      case 'click': this.tone(900, 0, 0.05, 'triangle', 0.08); break;
      case 'pop': this.tone(500, 0, 0.08, 'sine', 0.12, 900); break;
      case 'coin': this.tone(988, 0, 0.08, 'square', 0.06); this.tone(1319, 0.07, 0.2, 'square', 0.06); break;
      case 'star': this.tone(1047, 0, 0.15, 'triangle', 0.16); this.tone(1568, 0.08, 0.3, 'sine', 0.12); break;
      case 'warn': this.tone(880, 0, 0.1, 'square', 0.05); this.tone(880, 0.18, 0.1, 'square', 0.05); break;
      case 'takeoff': {
        const n = this.noise(2.6); const f = c.createBiquadFilter(); f.type = 'lowpass';
        f.frequency.setValueAtTime(200, c.currentTime); f.frequency.exponentialRampToValueAtTime(2200, c.currentTime + 2.2);
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + 1); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 2.6);
        n.connect(f); f.connect(g); g.connect(this.master!); n.start(); break;
      }
    }
  }
  noise(sec: number) {
    const c = this.ctx!; const b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate); const d = b.getChannelData(0);
    let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    const s = c.createBufferSource(); s.buffer = b; return s;
  }
  startAmbient() {
    if (!this.ambOn || this.amb) return; const c = this.ensure(); if (!c) return;
    const src = this.noise(4); src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    const g = c.createGain(); g.gain.value = 0.0001; g.gain.exponentialRampToValueAtTime(0.09, c.currentTime + 1.5);
    src.connect(f); f.connect(g); g.connect(this.master!); src.start();
    this.amb = { src, gain: g };
  }
  stopAmbient() {
    if (!this.amb || !this.ctx) return; const a = this.amb; this.amb = null;
    try { a.gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.5); a.src.stop(this.ctx.currentTime + 0.6); } catch { /* */ }
  }
}
export const audio = new AudioMan();
