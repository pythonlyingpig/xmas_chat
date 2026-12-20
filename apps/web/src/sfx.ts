/** 用 Web Audio 現場合成的小音效（不帶任何音檔）。 */
let ctx: AudioContext | null = null;
let enabled = true;

export function setSfxEnabled(on: boolean): void {
  enabled = on;
}

function ac(): AudioContext | null {
  if (!enabled) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.12, slideTo?: number): void {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(start: number, dur: number, gain = 0.2): void {
  const a = ac();
  if (!a) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const hp = a.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 2200;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(hp).connect(g).connect(a.destination);
  src.start(a.currentTime + start);
}

export const sfx = {
  send: () => tone(520, 0, 0.09, 'triangle', 0.08, 780),
  receive: () => {
    tone(880, 0, 0.12, 'sine', 0.1);
    tone(1175, 0.09, 0.18, 'sine', 0.1);
  },
  up: () => {
    tone(660, 0, 0.1, 'triangle', 0.09);
    tone(990, 0.08, 0.16, 'triangle', 0.09);
  },
  down: () => tone(300, 0, 0.28, 'sawtooth', 0.07, 140),
  blocked: () => {
    noise(0, 0.5, 0.3);
    tone(1800, 0, 0.08, 'square', 0.06);
    tone(1300, 0.06, 0.1, 'square', 0.05);
    tone(220, 0.25, 0.9, 'sawtooth', 0.1, 60);
  },
  clear: () => {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.11, 0.35, 'triangle', 0.11));
    tone(1568, 0.6, 0.9, 'sine', 0.1);
  },
};
