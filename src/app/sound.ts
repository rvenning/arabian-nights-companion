// Small synthesized sounds (no audio files): a dice rattle and a soft bell for the result.
// Off by default; the table switches them on in Settings or the header.
import { store } from './store';

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (!store.get().settings.sound) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function click(a: AudioContext, at: number, gain: number) {
  const len = Math.floor(a.sampleRate * 0.03);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = a.createBufferSource();
  src.buffer = buf;
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1800 + Math.random() * 1600;
  bp.Q.value = 1.2;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(bp).connect(g).connect(a.destination);
  src.start(at);
}

export function playRoll(durationMs = 800) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime;
  const hits = 9;
  for (let i = 0; i < hits; i++) {
    const p = i / (hits - 1);
    click(a, t0 + (durationMs / 1000) * p ** 1.6, 0.22 * (1 - p * 0.7));
  }
}

function bell(a: AudioContext, freq: number, at: number, gain: number, length = 1.6) {
  for (const [mult, g] of [[1, 1], [2.76, 0.35], [5.4, 0.12]] as const) {
    const o = a.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq * mult;
    const env = a.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain * g, at + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, at + length / mult ** 0.5);
    o.connect(env).connect(a.destination);
    o.start(at);
    o.stop(at + length);
  }
}

export function playReveal() {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  bell(a, 587.33, t, 0.08); // D5
  bell(a, 880, t + 0.12, 0.06); // A5
}

export function playTap() {
  const a = audio();
  if (!a) return;
  click(a, a.currentTime, 0.08);
}
