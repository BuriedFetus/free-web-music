// Measurements of a stereo render (48 kHz). Loudness after ITU-R BS.1770-4 (K-weighting, 400 ms blocks, gated);
// true peak by 4× oversampling; spectra in third-octave bands; and an overlap map between parts (a simple stand-in
// for the masking measures of Hafezi & Reiss 2015 / Ronan et al. 2018: two parts fight in a band when both are
// loud there at the same time and within 6 dB of each other).
export const SR = 48000;

class Biquad {
  private z1 = 0;
  private z2 = 0;
  constructor(private b: number[], private a: number[]) {}
  run(x: Float32Array): Float32Array {
    const [b0, b1, b2] = this.b, [, a1, a2] = this.a, y = new Float32Array(x.length);
    let z1 = this.z1, z2 = this.z2;
    for (let i = 0; i < x.length; i++) {
      const o = b0 * x[i] + z1;
      z1 = b1 * x[i] - a1 * o + z2;
      z2 = b2 * x[i] - a2 * o;
      y[i] = o;
    }
    this.z1 = z1;
    this.z2 = z2;
    return y;
  }
}

/** K-weighting at 48 kHz (BS.1770-4, table 1 and 2). */
function kweight(x: Float32Array) {
  const shelf = new Biquad([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]);
  const hp = new Biquad([1, -2, 1], [1, -1.99004745483398, 0.99007225036621]);
  return hp.run(shelf.run(x));
}

const lufsOf = (z: number) => -0.691 + 10 * Math.log10(Math.max(z, 1e-12));

export interface Loudness { integrated: number; shortMax: number; momentaryMax: number }
export function loudness(L: Float32Array, R: Float32Array): Loudness {
  const kl = kweight(L), kr = kweight(R);
  const blockZ = (start: number, len: number) => {
    let s = 0;
    for (let i = start; i < start + len; i++) s += kl[i] * kl[i] + kr[i] * kr[i];
    return s / len;
  };
  const B = Math.round(0.4 * SR), step = Math.round(0.1 * SR);
  const zs: number[] = [];
  for (let s = 0; s + B <= L.length; s += step) zs.push(blockZ(s, B));
  const above = zs.filter((z) => lufsOf(z) > -70);
  const rel = lufsOf(above.reduce((a, b) => a + b, 0) / Math.max(1, above.length)) - 10;
  const gated = above.filter((z) => lufsOf(z) > rel);
  const integrated = lufsOf(gated.reduce((a, b) => a + b, 0) / Math.max(1, gated.length));
  const S = 3 * SR;
  let shortMax = -Infinity;
  for (let s = 0; s + S <= L.length; s += step) shortMax = Math.max(shortMax, lufsOf(blockZ(s, S)));
  return { integrated, shortMax, momentaryMax: Math.max(...zs.map(lufsOf)) };
}

/** A 4× polyphase interpolator (windowed sinc, 12 taps a phase) for true peak. */
const TP_TAPS = (() => {
  const P = 4, N = 48, c = (N - 1) / 2, h: number[][] = [[], [], [], []];
  for (let n = 0; n < N; n++) {
    const t = (n - c) / P;
    const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * n) / (N - 1)) + 0.08 * Math.cos((4 * Math.PI * n) / (N - 1));
    h[n % P].push(sinc * w);
  }
  return h;
})();
export function truePeak(x: Float32Array): number {
  let m = 0;
  for (let i = 12; i < x.length; i++) {
    for (const ph of TP_TAPS) {
      let s = 0;
      for (let k = 0; k < ph.length; k++) s += ph[k] * x[i - k];
      if (Math.abs(s) > m) m = Math.abs(s);
    }
  }
  return m;
}

export interface Clip { samplePeak: number; truePeak: number; over: number; overPct: number; longestOver: number }
/** What a browser does with it: anything past ±1 is clipped. */
export function clipping(L: Float32Array, R: Float32Array): Clip {
  let pk = 0, over = 0, run = 0, longest = 0;
  for (let i = 0; i < L.length; i++) {
    const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    pk = Math.max(pk, a);
    if (a > 1) {
      over++;
      run++;
      longest = Math.max(longest, run);
    } else run = 0;
  }
  return { samplePeak: pk, truePeak: Math.max(truePeak(L), truePeak(R)), over, overPct: (100 * over) / L.length, longestOver: longest };
}

// ---- spectra ----
const N = 8192, HOP = 4096;
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k], ai = im[i + k], br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ar + br;
        im[i + k] = ai + bi;
        re[i + k + len / 2] = ar - br;
        im[i + k + len / 2] = ai - bi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
/** Third-octave band centres, 25 Hz … 16 kHz. */
export const BANDS = Array.from({ length: 29 }, (_, i) => 1000 * Math.pow(2, (i - 16) / 3));
const HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
const binBand = Int16Array.from({ length: N / 2 }, (_, k) => {
  const f = (k * SR) / N;
  if (f < 20) return -1;
  const i = Math.round(3 * Math.log2(f / 1000)) + 16;
  return i >= 0 && i < BANDS.length ? i : -1;
});
/** Band powers per frame (mono mid signal): frames × bands, in linear power. */
export function bandFrames(L: Float32Array, R: Float32Array): Float64Array[] {
  const out: Float64Array[] = [];
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let s = 0; s + N <= L.length; s += HOP) {
    for (let i = 0; i < N; i++) {
      re[i] = 0.5 * (L[s + i] + R[s + i]) * HANN[i];
      im[i] = 0;
    }
    fft(re, im);
    const b = new Float64Array(BANDS.length);
    for (let k = 1; k < N / 2; k++) if (binBand[k] >= 0) b[binBand[k]] += (re[k] * re[k] + im[k] * im[k]) / (N * N);
    out.push(b);
  }
  return out;
}
const db = (p: number) => 10 * Math.log10(Math.max(p, 1e-20));

/** The average spectrum in third-octave bands (dB), and its slope in dB per octave from 100 Hz to 10 kHz. */
export function spectrum(frames: Float64Array[]) {
  const avg = BANDS.map((_, b) => db(frames.reduce((a, f) => a + f[b], 0) / Math.max(1, frames.length)));
  const pts = BANDS.map((f, b) => [Math.log2(f / 1000), avg[b]] as const).filter(([o]) => o >= Math.log2(0.1) && o <= Math.log2(10));
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const slope = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  return { bands: avg, slope };
}

export const REGIONS: [string, number, number][] = [
  ['sub <60', 20, 60], ['bass 60–120', 60, 120], ['low-mid 120–250 (mud)', 120, 250], ['boxy 250–500', 250, 500],
  ['mid 500–2k', 500, 2000], ['presence 2–6k', 2000, 6000], ['air 6k+', 6000, 20000],
];
const regionOf = (f: number) => REGIONS.findIndex(([, a, b]) => f >= a && f < b);

/** Share of the energy in each region (%). */
export function regions(frames: Float64Array[]) {
  const e = REGIONS.map(() => 0);
  for (const f of frames) BANDS.forEach((c, b) => { const r = regionOf(c); if (r >= 0) e[r] += f[b]; });
  const t = e.reduce((a, b) => a + b, 0) || 1;
  return e.map((v) => (100 * v) / t);
}

/**
 * Overlap between parts: for each pair and region, the share of time (of the frames where either plays loudly
 * there) in which both are within 6 dB of each other and no more than 10 dB under the mix in that band.
 */
export function overlap(stems: Record<string, Float64Array[]>, from = 0, to = Infinity) {
  const names = Object.keys(stems);
  const nF = Math.min(...names.map((n) => stems[n].length), to);
  const res: { a: string; b: string; region: string; pct: number }[] = [];
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++)
      REGIONS.forEach(([rname], r) => {
        let active = 0, fight = 0;
        for (let f = from; f < nF; f++) {
          let A = 0, Bp = 0, M = 0;
          BANDS.forEach((c, b) => {
            if (regionOf(c) !== r) return;
            A += stems[names[i]][f][b];
            Bp += stems[names[j]][f][b];
            for (const n of names) M += stems[n][f][b];
          });
          const la = db(A), lb = db(Bp), lm = db(M);
          if (Math.max(la, lb) < -60 || Math.max(la, lb) < lm - 10) continue;
          active++;
          if (Math.abs(la - lb) < 6 && Math.min(la, lb) > lm - 10) fight++;
        }
        if (active > 0) res.push({ a: names[i], b: names[j], region: rname, pct: (100 * fight) / active });
      });
  return res.sort((p, q) => q.pct - p.pct);
}

/** Below 120 Hz: how much is side (L−R) against mid (dB); −20 or lower = solid in mono. */
export function lowSide(L: Float32Array, R: Float32Array) {
  const lp = () => [new Biquad(...lpf(120)), new Biquad(...lpf(120))];
  const [a1, a2] = lp(), [b1, b2] = lp();
  const M = new Float32Array(L.length), S = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) {
    M[i] = 0.5 * (L[i] + R[i]);
    S[i] = 0.5 * (L[i] - R[i]);
  }
  const m = a2.run(a1.run(M)), s = b2.run(b1.run(S));
  let em = 0, es = 0;
  for (let i = 0; i < m.length; i++) {
    em += m[i] * m[i];
    es += s[i] * s[i];
  }
  return db(es) - db(em);
}
function lpf(fc: number): [number[], number[]] {
  const w = (2 * Math.PI * fc) / SR, al = Math.sin(w) / (2 * Math.SQRT1_2), c = Math.cos(w), a0 = 1 + al;
  return [[(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0], [1, (-2 * c) / a0, (1 - al) / a0]];
}

export const dBFS = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));

/** The meters checked against known answers (EBU Tech 3341: a 1 kHz sine at −23 dBFS in both channels reads −23.0
 *  LUFS; a sine at fs/4 sampled 45° off its peak reads 3 dB low on sample peak and right on true peak). */
export function selfTest(): string[] {
  const n = SR * 5, A = Math.pow(10, -23 / 20), s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = A * Math.sin((2 * Math.PI * 1000 * i) / SR);
  const lu = loudness(s, s).integrated;
  const q = new Float32Array(SR);
  for (let i = 0; i < q.length; i++) q[i] = Math.sin((2 * Math.PI * (SR / 4) * i) / SR + Math.PI / 4);
  const sp = dBFS(Math.max(...q.map(Math.abs))), tp = dBFS(truePeak(q));
  return [
    `${Math.abs(lu + 23) < 0.1 ? 'PASS' : 'FAIL'} loudness: 1 kHz at −23 dBFS reads ${lu.toFixed(2)} LUFS (want −23.0)`,
    `${Math.abs(sp + 3.01) < 0.05 && Math.abs(tp) < 0.2 ? 'PASS' : 'FAIL'} true peak: sample peak ${sp.toFixed(2)} dB, true peak ${tp.toFixed(2)} dB (want −3.01 and 0)`,
  ];
}
