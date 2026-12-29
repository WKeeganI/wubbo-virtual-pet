import { createRng } from "@wubbo/brain";

export const lengths = { step: 0.12, splash: 0.58, munch: 0.19, snore: 1.24, chirp: 0.32 };
export type Effect = keyof typeof lengths;

/** Short mono clips, generated once on first use. No fetching or decoding in the render loop. */
export function samplesFor(effect: Effect, rate: number) {
  const samples = new Float32Array(Math.ceil(rate * lengths[effect]));
  const random = createRng(718);
  const tau = Math.PI * 2;
  function layer(start: number, duration: number, level: number, sample: (p: number) => number) {
    const offset = Math.round(start * rate);
    const n = Math.min(samples.length - offset, Math.round(duration * rate));
    for (let i = 0; i < n; i++) {
      const p = i / (n - 1);
      const envelope = Math.min(1, p * 14) * (1 - p) ** 2;
      samples[offset + i] = (samples[offset + i] ?? 0) + level * envelope * sample(p);
    }
  }

  // Integrate the changing frequency so the glides never jump between waveforms.
  function glide(start: number, duration: number, level: number, from: number, to: number) {
    let phase = 0;
    layer(start, duration, level, (p) => {
      phase += (tau * (from + (to - from) * Math.sin(p * Math.PI * 0.72))) / rate;
      return Math.sin(phase) + 0.13 * Math.sin(2 * phase);
    });
  }

  // Subtract two low-pass filters to keep the noisy part soft and within a chosen band.
  function rustle(start: number, duration: number, level: number, low: number, high: number) {
    const slow = 1 - Math.exp((-tau * low) / rate);
    const fast = 1 - Math.exp((-tau * high) / rate);
    let bass = 0;
    let treble = 0;
    layer(start, duration, level, () => {
      const noise = random.next() * 2 - 1;
      bass += slow * (noise - bass);
      treble += fast * (noise - treble);
      return treble - bass;
    });
  }

  switch (effect) {
    case "step":
      glide(0, 0.12, 0.13, 185, 82);
      rustle(0.012, 0.08, 0.09, 240, 1500);
      break;
    case "splash":
      rustle(0, 0.58, 0.12, 420, 3400);
      rustle(0.065, 0.35, 0.19, 160, 1200);
      glide(0, 0.17, 0.089, 138, 298);
      for (let i = 0; i < 18; i++) {
        const pitch = 280 + random.next() * 1250;
        glide(0.02 + random.next() * 0.4, 0.054, 0.046, pitch, pitch * 1.6);
      }
      break;
    case "munch":
      glide(0, 0.18, 0.14, 390, 130);
      for (const start of [0.005, 0.012, 0.043, 0.065, 0.098, 0.125]) {
        rustle(start, 0.018 + random.next() * 0.023, 0.2 - start, 600, 4800);
        glide(start, 0.023, 0.06, 850 + random.next() * 800, 380);
      }
      break;
    case "snore":
      rustle(0, 1.24, 0.19, 280, 1250);
      layer(0, 1.24, 0.19, (p) => {
        const breath = Math.sin(tau * (181 * p - 14 * p * p));
        return breath * (0.66 + 0.34 * Math.sin(tau * 24 * p)) * Math.sin(Math.PI * p);
      });
      break;
    case "chirp":
      glide(0, 0.19, 0.12, 490, 960);
      glide(0.116, 0.204, 0.095, 815, 565);
      break;
  }
  return samples;
}
