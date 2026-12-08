// corchi squishy · ASMR sound engine
// One shared engine for both squishy pages.
//  - Every sound is a small synth "recipe" built from a few textures (crackle, squelch, bubble, body).
//  - Each recipe belongs to a loudness tier and carries a calibration gain measured offline
//    (see CAL below, produced by calibrate()), so every sound lands at its tier's level.
//  - Each play is varied slightly (random grain timing and pitch inside each recipe, level ±1.5 dB) so nothing repeats mechanically.
//  - Stereo: callers pass pan (-1 left … 1 right), e.g. which hand / where the finger is.
//  - The master bus only has a gentle peak limiter, no heavy compression, so levels stay steady.

export const TIER = { ui: -36, mat: -30, peak: -27, burst: -22 };   // target loudness, LUFS (momentary max)
export const PEAK = { ui: -16, mat: -12, peak: -9, burst: -4 };    // peak ceilings, dBFS (before the master lift)

const rnd = (a, b) => a + Math.random() * (b - a);
const db = v => Math.pow(10, v / 20);
const NOISE = new WeakMap();
function noise(c) { // 2 s of white noise per context, reused with random offsets
  let b = NOISE.get(c); if (b) return b;
  b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; NOISE.set(c, b); return b;
}
function biq(c, type, f, q = .7, gain = 0) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; }
function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }
function pan(c, dest, p) { if (!p || !c.createStereoPanner) return dest; const s = c.createStereoPanner(); s.pan.value = Math.max(-1, Math.min(1, p)); s.connect(dest); return s; }

// ---------- textures ----------
// filtered noise with an amplitude envelope; `shape` = [[t(0..1), level], ...]
function hiss(c, dest, t, dur, filters, shape, amp = 1, rate = 1) {
  const s = c.createBufferSource(); s.buffer = noise(c); s.playbackRate.value = rate;
  const g = c.createGain(); g.gain.setValueAtTime(0, t);
  for (const [x, v] of shape) g.gain.linearRampToValueAtTime(v * amp, t + x * dur);
  chain(s, ...filters, g, dest); s.start(t, rnd(0, 1.5), dur + .05); s.stop(t + dur + .05); return filters;
}
// sparse clicks (crisp wax, ice, perlite, glitter): a fresh buffer of tiny decaying bursts,
// RMS-normalised so the random click count never changes the loudness
function crackle(c, dest, t, dur, { rate = 40, clickMs = [.3, 2.5], bp = [2600, .6], hp = 900, lp = 9000, amp = 1, curve = x => 1, seedAmp = [.25, 1] } = {}) {
  const sr = c.sampleRate, n = Math.max(1, Math.floor(sr * dur)), b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
  let tt = 0; const count = Math.max(1, Math.round(rate * dur * rnd(.8, 1.2)));
  for (let k = 0; k < count; k++) {
    tt = Math.random() * dur; const at = Math.floor(tt * sr); const len = Math.floor(sr * rnd(clickMs[0], clickMs[1]) / 1000);
    const a = rnd(seedAmp[0], seedAmp[1]) * curve(tt / dur) * (Math.random() < .5 ? -1 : 1);
    for (let i = 0; i < len && at + i < n; i++) d[at + i] += a * (Math.random() * 2 - 1) * Math.exp(-5 * i / len);
  }
  // soften the spikiest clicks (crest ≤ ~12 dB) so crunch stays crisp but never stabs the ear, then normalise
  let e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i]; let rms = Math.sqrt(e / n + 1e-9); const k = rms * 4;
  for (let i = 0; i < n; i++) d[i] = k * Math.tanh(d[i] / k);
  e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i]; const norm = .12 / Math.sqrt(e / n + 1e-9);
  for (let i = 0; i < n; i++) d[i] *= norm;
  const s = c.createBufferSource(); s.buffer = b; const g = c.createGain(); g.gain.value = amp;
  const f = [biq(c, 'highpass', hp, .5)]; if (bp) f.push(biq(c, 'peaking', bp[0], bp[1], 5)); f.push(biq(c, 'lowpass', lp, .5));
  chain(s, ...f, g, dest); s.start(t);
}
// wet squelch, built like real goo: a muffled low "press" bed plus many tiny air-pocket pops
// (soft rising sine blips under a low-pass). No hissy band-passed noise, which sounded harsh.
function squelch(c, dest, t, dur, { f0 = 400, f1 = 1000, q = 5, amp = 1, flutter = .5, lp = 2600 } = {}) {
  const soft = biq(c, 'lowpass', Math.min(lp, 2200), .5); soft.connect(dest);
  // muffled bed: the hand pressing into gel
  const bed = biq(c, 'lowpass', 260, .8); bed.frequency.setValueAtTime(220, t); bed.frequency.linearRampToValueAtTime(380, t + dur * .4); bed.frequency.linearRampToValueAtTime(200, t + dur);
  hiss(c, dest, t, dur, [bed, biq(c, 'lowpass', 700, .5)], [[0, 0], [.2, 1], [.65, .75], [1, 0]], amp * 1.6);
  // air pockets: clustered, random-size pops that rise in pitch through the squeeze
  const n = Math.max(3, Math.round(dur * (28 + 40 * flutter)));
  for (let i = 0; i < n; i++) {
    const x = Math.pow(Math.random(), .9), tt = t + x * dur, env = Math.sin(Math.PI * Math.min(.98, x + .02));
    const f = Math.min(1800, (f0 + (f1 - f0) * x) * rnd(.6, 1.15));
    bubble(c, soft, tt, f, amp * env * rnd(.05, .16), rnd(.012, .035), rnd(1.2, 1.55));
  }
}
// a single liquid bubble / drop (Minnaert-style rising sine)
function bubble(c, dest, t, f = 700, amp = .3, len = .045, rise = 1.7) {
  const o = c.createOscillator(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * rise, t + len * .8);
  const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  chain(o, g, dest); o.start(t); o.stop(t + len + .02);
}
// sticky "tck": a tiny band-passed noise smack, the sound of thick goo letting go (no tonal chirp)
function tack(c, dest, t, f = 600, amp = .3, len = .008) {
  hiss(c, dest, t, len, [biq(c, 'bandpass', f, 1.8), biq(c, 'lowpass', 1600, .5)], [[0, 1], [.3, .5], [1, 0]], amp * 3);
}
// soft tonal blip (UI): sine with a gentle pitch glide and a 2nd partial
function blip(c, dest, t, f0, f1, len, amp = .3, partial = .15) {
  for (const [m, a] of [[1, 1], [2, partial]]) { if (!a) continue;
    const o = c.createOscillator(); o.frequency.setValueAtTime(f0 * m, t); o.frequency.exponentialRampToValueAtTime(f1 * m, t + len);
    const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(amp * a, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    chain(o, g, dest); o.start(t); o.stop(t + len + .02); }
}
// low, close "press" body: low-passed noise swell + a faint sub thump
function body(c, dest, t, dur, { lo = 220, hi = 520, amp = 1, thump = 80, thumpAmp = .25 } = {}) {
  const lp = biq(c, 'lowpass', lo, .9); lp.frequency.setValueAtTime(lo, t); lp.frequency.linearRampToValueAtTime(hi, t + dur * .4); lp.frequency.linearRampToValueAtTime(lo * .8, t + dur);
  hiss(c, dest, t, dur, [lp, biq(c, 'lowpass', Math.max(700, hi * 1.6), .5)], [[0, 0], [.25, 1], [.6, .7], [1, 0]], amp * 2.5);
  if (thump) { const o = c.createOscillator(); o.frequency.setValueAtTime(thump * 1.3, t); o.frequency.exponentialRampToValueAtTime(thump * .8, t + .2);
    const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(thumpAmp, t + .03); g.gain.exponentialRampToValueAtTime(.0001, t + .26);
    chain(o, g, dest); o.start(t); o.stop(t + .3); }
}
function stereo(c, dest, p) { return pan(c, dest, p); }

// clicky add-in materials: clicks per knock, click length and spacing (ms), click colour (band-pass Hz, Q),
// goo damping (low-pass), a low body knock, optional faint ring / rubber squeak, and a level trim measured offline
const CLICKY_K = {
  brick:    { n: [4, 7],  ms: [3, 7],   gap: [6, 16],  bp: 1050, q: .8,  lp: 3000, tail: .7,  body: 320, bodyAmp: .1,  bodyLen: .03,  g: 1.1 },
  petal:    { n: [6, 10], ms: [2, 5],   gap: [4, 10],  bp: 1450, q: .9,  lp: 3600, tail: .6,  body: 0,   g: 1.1 },
  magic:    { n: [2, 3],  ms: [5, 9],   gap: [12, 25], bp: 1100, q: .8,  lp: 3600, tail: .55, body: 300, bodyAmp: .12, bodyLen: .035, ring: 1900, g: 1.0 },
  softtube: { n: [1, 2],  ms: [10, 18], gap: [20, 35], bp: 600,  q: .7,  lp: 1400, tail: .5,  body: 220, bodyAmp: .16, bodyLen: .05,  squeak: true, g: 1.1 },
  button:   { n: [2, 3],  ms: [4, 7],   gap: [18, 30], bp: 950,  q: 1.2, lp: 3000, tail: .8,  body: 520, bodyAmp: .1,  bodyLen: .02,  g: 1.6 },
};
// ---------- recipes ----------
// fn(c, dest, t, p): p.amt (0..1 strength), p.short (gesture grain), p.i (index for pitched UI), p.dir
const PENTA = [784, 880, 1047, 1175, 1319, 1568, 1760];
export const R = {
  // UI · a soft "gummy" family
  tap:     { tier: 'ui', fn: (c, d, t) => { blip(c, d, t, 560, 470, .07, .3, .1); hiss(c, d, t, .012, [biq(c, 'bandpass', 1800, 1.2)], [[0, 1], [1, 0]], .25); } },
  step:    { tier: 'ui', fn: (c, d, t, p) => { const up = (p.dir ?? 1) > 0; const bp = biq(c, 'bandpass', up ? 500 : 1500, 1.4); bp.frequency.exponentialRampToValueAtTime(up ? 1500 : 500, t + .18);
             hiss(c, d, t, .18, [bp], [[0, 0], [.5, 1], [1, 0]], .7); blip(c, d, t + .13, up ? 520 : 440, up ? 600 : 400, .09, .22, .1); } },
  select:  { tier: 'ui', fn: (c, d, t, p) => { const f = PENTA[((p.i ?? 0) % PENTA.length + PENTA.length) % PENTA.length]; blip(c, d, t, f, f, .16, .14, .25); blip(c, d, t + .035, f * 1.5, f * 1.5, .14, .07, .2); } },
  scoop:   { tier: 'ui', fn: (c, d, t) => { const bp = biq(c, 'bandpass', 2300, 2); bp.frequency.exponentialRampToValueAtTime(1600, t + .14);
             hiss(c, d, t, .14, [bp], [[0, 0], [.3, 1], [.7, .6], [1, 0]], .5);
             crackle(c, stereo(c, d, rnd(-.3, .3)), t + .16, .32, { rate: 40, hp: 4000, bp: [7000, .8], lp: 11000, amp: .5, curve: x => 1 - x }); } },
  undo:    { tier: 'ui', fn: (c, d, t) => { blip(c, d, t, 520, 360, .11, .3, .08); } },
  nope:    { tier: 'ui', fn: (c, d, t) => { blip(c, d, t, 330, 300, .08, .3, 0); blip(c, d, t + .12, 290, 250, .1, .3, 0); } },
  shutter: { tier: 'ui', fn: (c, d, t) => { hiss(c, d, t, .03, [biq(c, 'bandpass', 2400, 1)], [[0, 1], [1, 0]], .5); blip(c, d, t + .04, 600, 900, .16, .2, .15); } },
  start:   { tier: 'ui', fn: (c, d, t) => { blip(c, d, t, 420, 720, .18, .28, .12); bubble(c, d, t + .12, 900, .1); } },
  seal:    { tier: 'ui', fn: (c, d, t) => { hiss(c, d, t, .2, [biq(c, 'bandpass', 900, .8)], [[0, 0], [.2, 1], [1, 0]], .5); blip(c, d, t + .12, 600, 900, .2, .22, .2); } },
  drip:    { tier: 'ui', fn: (c, d, t) => { bubble(c, d, t, rnd(800, 1300), .35, .05, 1.8); } },

  // crispy squishy
  dipIn:   { tier: 'mat', fn: (c, d, t) => { body(c, d, t, .45, { lo: 180, hi: 420, amp: 1, thump: 90, thumpAmp: .3 }); for (let i = 0; i < 4; i++) bubble(c, d, t + .12 + i * rnd(.06, .12), rnd(320, 560), .12, .07, 1.5); } },
  dipOut:  { tier: 'mat', fn: (c, d, t) => { squelch(c, d, t, .3, { f0: 300, f1: 700, q: 3, amp: .6 }); for (let i = 0; i < 3; i++) bubble(c, d, t + .25 + i * rnd(.15, .3), rnd(800, 1200), .2, .05, 1.8); } },
  crack:   { tier: 'mat', fn: (c, d, t, p) => { const a = p.amt ?? .5;
             crackle(c, d, t, .1 + .16 * a, { rate: 90 + 160 * a, clickMs: [.3, 1.6], hp: 1400, bp: [3200, .7], lp: 9000, curve: x => 1 - x * .7 });
             crackle(c, d, t, .05 + .08 * a, { rate: 20 + 30 * a, clickMs: [1, 4], hp: 300, bp: [1100, 1], lp: 2400, amp: .6 }); } },
  shatter: { tier: 'peak', fn: (c, d, t) => { crackle(c, stereo(c, d, -.5), t, .32, { rate: 140, hp: 1400, bp: [3200, .7], lp: 9500, curve: x => Math.pow(1 - x, 1.5) });
             crackle(c, stereo(c, d, .5), t + .02, .32, { rate: 140, hp: 1400, bp: [3600, .7], lp: 9500, curve: x => Math.pow(1 - x, 1.5) });
             crackle(c, d, t, .2, { rate: 60, clickMs: [1, 5], hp: 200, bp: [900, 1], lp: 2200, amp: .7 }); body(c, d, t, .2, { lo: 160, hi: 260, amp: .3, thump: 70, thumpAmp: .2 }); } },
  // clay: fine dry crumbs are the star; the low press is a short, quiet base that fades on fast repeats (p.fat)
  clay:    { tier: 'mat', steady: true, fn: (c, d, t, p) => { const k = p.short ? .6 : 1, base = db(-10 * (p.fat || 0));
             body(c, d, t, .2 * k, { lo: 200, hi: 480, amp: .55 * base, thump: (p.short || (p.fat || 0) > .25) ? 0 : 85, thumpAmp: .1 * base });
             crackle(c, d, t + .01, .3 * k, { rate: 85, clickMs: [.5, 2], seedAmp: [.35, .9], hp: 1200, bp: [2400, .8], lp: 5200, amp: .9, curve: x => Math.sin(Math.PI * Math.min(1, x * 1.2)) }); } },
  // thick petroleum jelly: slow, low, dense press with a few soft sticky smacks; no bright bubbles
  vaseline:{ tier: 'mat', fn: (c, d, t, p) => { const k = p.short ? .6 : 1;
             body(c, d, t, .42 * k, { lo: 130, hi: 300, amp: 1, thump: p.short ? 0 : 75, thumpAmp: .14 });
             squelch(c, d, t + .03, .38 * k, { f0: 200, f1: 460, flutter: .15, amp: .55, lp: 1200 });
             const n = p.short ? 2 : 3 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) tack(c, d, t + rnd(.05, .38 * k), rnd(380, 760), rnd(.12, .25)); } },
  flour:   { tier: 'mat', fn: (c, d, t, p) => { const k = p.short ? .6 : 1; hiss(c, d, t, .38 * k, [biq(c, 'highpass', 180, .5), biq(c, 'lowpass', 900, .6)], [[0, 0], [.3, 1], [.7, .7], [1, 0]], 1.6);
             crackle(c, d, t, .34 * k, { rate: 160, clickMs: [.2, .8], hp: 2500, bp: null, lp: 6000, amp: .22, seedAmp: [.1, .5] }); } },
  // slow-rise coconut oil: a soft, creamy fine crackle (like pressing firm butter) over a quiet low base that fades on fast repeats
  coconut: { tier: 'mat', steady: true, fn: (c, d, t, p) => { const k = p.short ? .6 : 1, base = db(-10 * (p.fat || 0));
             body(c, d, t, .26 * k, { lo: 150, hi: 360, amp: .5 * base, thump: 0 });
             crackle(c, d, t + .02, .4 * k, { rate: 140, clickMs: [.4, 1.4], hp: 900, bp: [1800, .7], lp: 3600, amp: .9, seedAmp: [.3, .7], curve: x => Math.sin(Math.PI * x) }); } },
  // one add-in knocking another inside the ball: a single dry plastic/glass tap, pitch by material (p.f), softer through jelly
  // one add-in knocking another inside the ball: a single dry tap, pitch by material (p.f); p.mat shapes the body:
  // plastic (default), light (petals: thinner, brighter), chime (magic circles: a tiny ring), soft (soft tubes: dull, rounded), wood (buttons: short, woody)
  clack:   { tier: 'ui', fn: (c, d, t, p) => { const m = p.mat || 'plastic', f = (p.f || 1800) * rnd(.9, 1.12), n = p.double ? 2 : 1;
             const len = m === 'soft' ? .045 : m === 'wood' ? .02 : .028, lp = m === 'soft' ? 1500 : m === 'wood' ? 2200 : 3400, amp = m === 'light' ? .12 : m === 'soft' ? .13 : m === 'wood' ? .16 : .14;
             for (let i = 0; i < n; i++) { const tt = t + i * rnd(.018, .035), a = i ? .55 : 1;
               const o = c.createOscillator(); o.type = m === 'soft' ? 'sine' : 'triangle'; o.frequency.value = f; const g = c.createGain();
               g.gain.setValueAtTime(.0001, tt); g.gain.exponentialRampToValueAtTime(amp * a, tt + (m === 'soft' ? .004 : .0015)); g.gain.exponentialRampToValueAtTime(.0001, tt + len);
               chain(o, biq(c, 'lowpass', lp, .6), g, d); o.start(tt); o.stop(tt + len + .01);
               if (m !== 'soft') tack(c, d, tt, f * (m === 'wood' ? 1.2 : 1.6), (m === 'wood' ? .07 : .1) * a, .006);
               if (m === 'chime' && !i) { const o2 = c.createOscillator(); o2.frequency.value = f * 2.4; const g2 = c.createGain();
                 g2.gain.setValueAtTime(.0001, tt); g2.gain.exponentialRampToValueAtTime(.035, tt + .003); g2.gain.exponentialRampToValueAtTime(.0001, tt + .16); chain(o2, g2, d); o2.start(tt); o2.stop(tt + .18); } } } },
  // clicky add-ins grinding against each other inside the goo: not a pitched beep but a tiny crunch,
  // a cluster of dry noise clicks, low-passed because the filling damps the highs. p.kind picks the material:
  // brick (hollow ABS, studs catch: crunchy cluster + hollow knock), petal (thin ABS: lighter, crispier rustle),
  // magic (thick acrylic disc: fewer, flatter clacks with a faint glassy ring), softtube (soft PVC: muffled rubbery tok),
  // button (resin, two flat faces: dry woody tok-tok)
  clicky:  { tier: 'ui', fn: (c, d, t, p) => { const K = CLICKY_K[p.kind] || CLICKY_K.brick, a = p.amt ?? .5;
             const out = biq(c, 'lowpass', K.lp, .5), g = c.createGain(); g.gain.value = K.g; chain(g, out, d);
             const n = Math.max(1, Math.round(rnd(K.n[0], K.n[1]) * (.75 + .5 * a))); let tt = t;
             for (let i = 0; i < n; i++) { hiss(c, g, tt, rnd(K.ms[0], K.ms[1]) / 1000, [biq(c, 'bandpass', K.bp * rnd(.8, 1.25), K.q)], [[0, 1], [.15, .55], [1, 0]], rnd(.55, 1) * (i ? K.tail : 1) * 1.6);
               tt += rnd(K.gap[0], K.gap[1]) / 1000; }
             if (K.body) { const o = c.createOscillator(); o.frequency.setValueAtTime(K.body * 1.15, t); o.frequency.exponentialRampToValueAtTime(K.body * .85, t + .03); const bg = c.createGain();
               bg.gain.setValueAtTime(.0001, t); bg.gain.exponentialRampToValueAtTime(K.bodyAmp, t + .002); bg.gain.exponentialRampToValueAtTime(.0001, t + K.bodyLen); chain(o, bg, g); o.start(t); o.stop(t + K.bodyLen + .01); }
             if (K.ring) { const o = c.createOscillator(); o.frequency.value = K.ring * rnd(.97, 1.03); const rg = c.createGain();
               rg.gain.setValueAtTime(.0001, t); rg.gain.exponentialRampToValueAtTime(.018, t + .002); rg.gain.exponentialRampToValueAtTime(.0001, t + .07); chain(o, rg, g); o.start(t); o.stop(t + .08); }
             if (K.squeak) { const bp = biq(c, 'bandpass', 700, 6); bp.frequency.setValueAtTime(700, t); bp.frequency.linearRampToValueAtTime(1250, t + .05);
               hiss(c, g, t + .004, .055, [bp], [[0, 0], [.3, 1], [1, 0]], .5); } } },
  blocks:  { tier: 'mat', fn: (c, d, t, p) => { const n = p.short ? 2 + (Math.random() * 2 | 0) : 4 + (Math.random() * 3 | 0);
             for (let i = 0; i < n; i++) { const tt = t + i * rnd(.025, .06), f = rnd(1300, 2400); const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
               const g = c.createGain(); g.gain.setValueAtTime(.0001, tt); g.gain.exponentialRampToValueAtTime(rnd(.08, .16), tt + .002); g.gain.exponentialRampToValueAtTime(.0001, tt + .03);
               chain(o, biq(c, 'lowpass', 3000, .6), g, stereo(c, d, rnd(-.35, .35))); o.start(tt); o.stop(tt + .04); }
             body(c, d, t, .2, { lo: 180, hi: 300, amp: .35, thump: 0 }); } },
  // finger lifting off sticky goo: a short run of low smacks that speed up as it lets go
  peel:    { tier: 'mat', fn: (c, d, t, p) => { const a = p.amt ?? .5; body(c, d, t, .22, { lo: 160, hi: 340, amp: .45, thump: 0 });
             let tt = t; const n = 3 + Math.round(3 * a); for (let i = 0; i < n; i++) { tack(c, d, tt, rnd(420, 820) * (1 + i * .05), rnd(.14, .26) * (1 - i / (n + 2))); tt += rnd(.05, .09) * (1 - i / (n + 1)); } } },

  // handmade ball
  ballVaseline: { tier: 'mat', fn: (c, d, t, p) => { const k = p.short ? .6 : 1; squelch(c, d, t, .4 * k, { f0: 360, f1: 950, q: 5, flutter: .55 });
             body(c, d, t, .36 * k, { lo: 140, hi: 300, amp: .7, thump: p.short ? 0 : 110, thumpAmp: .2 }); for (let i = 0; i < (p.short ? 1 : 2); i++) bubble(c, d, t + rnd(.1, .3 * k), rnd(380, 700), .1); } },
  slush:   { tier: 'mat', fn: (c, d, t, p) => { const k = p.short ? .6 : 1; crackle(c, d, t, .36 * k, { rate: 110, clickMs: [.4, 2], hp: 1200, bp: [2600, .8], lp: 6500, curve: x => Math.sin(Math.PI * x) });
             squelch(c, d, t, .34 * k, { f0: 300, f1: 600, q: 2.5, amp: .45, lp: 1400 }); } },
  slime:   { tier: 'mat', fn: (c, d, t, p) => { const k = p.short ? .6 : 1; squelch(c, d, t, .36 * k, { f0: 320, f1: 950, q: 3, flutter: .6 });
             const n = p.short ? 2 : 3 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) bubble(c, d, t + rnd(.04, .34 * k), rnd(380, 1000), .14, rnd(.035, .06)); } },
  stretch: { tier: 'mat', fn: (c, d, t, p) => { const a = p.amt ?? .5; squelch(c, d, t, .32, { f0: 500 + 500 * a, f1: 1300 + 900 * a, q: 9, flutter: .75, lp: 3200, amp: .8 });
             for (let i = 0; i < 2; i++) bubble(c, d, t + .1 + i * .08, rnd(1500, 2500), .07, .02, 1.3); } },
  coreCrack: { tier: 'mat', fn: (c, d, t, p) => { const a = p.amt ?? .5; crackle(c, d, t, .09 + .08 * a, { rate: 130 + 120 * a, clickMs: [.3, 1.2], hp: 1600, bp: [3400, .7], lp: 9000 }); } },
  // the climax of the whole ball: the wax core gives way. Its own, louder tier: a deep thump you feel,
  // the shell shattering, a wet burst of filling, then a few last bits of shell settling
  coreBurst: { tier: 'burst', fn: (c, d, t) => { body(c, d, t, .38, { lo: 110, hi: 260, amp: 1.1, thump: 82, thumpAmp: .75 });
             R.shatter.fn(c, d, t + .005); hiss(c, d, t + .02, .3, [biq(c, 'lowpass', 800, .7)], [[0, 1], [.3, .6], [1, 0]], .8);
             squelch(c, d, t + .03, .32, { f0: 300, f1: 900, q: 4, flutter: .5 });
             crackle(c, d, t + .22, .35, { rate: 40, clickMs: [.3, 1.4], hp: 1400, bp: [3000, .7], lp: 8000, amp: .45, curve: x => 1 - x }); } },
  perlite: { tier: 'mat', fn: (c, d, t, p) => { const k = p.short ? .6 : 1; crackle(c, stereo(c, d, -.25), t, .42 * k, { rate: 220, clickMs: [.2, .9], hp: 2200, bp: [4200, .6], lp: 8000, seedAmp: [.1, 1], curve: x => Math.sin(Math.PI * x) });
             crackle(c, stereo(c, d, .25), t + .01, .42 * k, { rate: 220, clickMs: [.2, .9], hp: 2200, bp: [3800, .6], lp: 8000, seedAmp: [.1, 1], curve: x => Math.sin(Math.PI * x) }); } },
  pop:     { tier: 'peak', fn: (c, d, t) => { bubble(c, d, t, 260, .45, .09, 2); hiss(c, d, t, .015, [biq(c, 'bandpass', 1500, 1)], [[0, 1], [1, 0]], .6);
             squelch(c, d, t + .05, .3, { f0: 280, f1: 700, q: 3, amp: .6 }); for (let i = 0; i < 3; i++) bubble(c, d, t + .1 + i * rnd(.05, .1), rnd(500, 900), .12); } },
  knead:   { tier: 'mat', fn: (c, d, t, p) => { const blend = p.amt ?? 0; body(c, d, t, .42, { lo: 190, hi: 480, amp: 1, thump: 70, thumpAmp: .15 });
             squelch(c, d, t + .05, .34, { f0: 300, f1: 700, q: 3, amp: .35 + .35 * blend, lp: 1500 });
             if (blend < .7) crackle(c, d, t + .04, .3, { rate: 40 * (1 - blend), hp: 1500, bp: [2800, .8], lp: 6000, amp: .35 }); if (Math.random() < .6) bubble(c, d, t + rnd(.15, .35), rnd(400, 700), .08); } },
};

// calibration gains (linear) measured by calibrate(): bring each recipe to its tier's loudness
export let CAL = {"clicky":0.3,"clack":1.0,"tap":0.4948,"step":0.2733,"select":0.5945,"scoop":0.1218,"undo":0.433,"nope":0.3368,"shutter":0.3449,"start":0.3499,"seal":0.2387,"drip":0.4567,"dipIn":0.1367,"dipOut":0.4178,"crack":0.1213,"shatter":0.1413,"clay":0.1395,"vaseline":0.1576,"flour":0.1425,"coconut":0.1499,"blocks":0.6447,"peel":0.4894,"ballVaseline":0.1669,"slush":0.1329,"slime":0.2289,"stretch":0.2954,"coreCrack":0.1296,"coreBurst":0.2226,"perlite":0.1109,"pop":0.4737,"knead":0.1237};

// ---------- runtime ----------
let ctx = null, bus = null;
const last = {}, fat = {}; let voices = 0;
export function audio() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
    bus = ctx.createGain(); bus.gain.value = 1;
    const hp = biq(ctx, 'highpass', 30, .5);
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 4; lim.ratio.value = 8; lim.attack.value = .002; lim.release.value = .12;
    const out = ctx.createGain(); out.gain.value = db(8); // lift the whole calibrated mix to a comfortable listening level
    chain(bus, hp, lim, out, ctx.destination); }
  if (ctx.state !== 'running') revive();
  return ctx;
}
// Phones: when the browser goes to the background, iOS "interrupts" (and Android suspends) the audio context.
// It only comes back from a user gesture, and sometimes not at all, so: resume on return / next touch,
// play a silent buffer to unlock it, and if it still won't run, build a fresh context.
let reviving = false;
function unlock(c) { try { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } catch (e) { } }
function rebuild() { try { if (ctx && ctx.state !== 'closed') ctx.close().catch(() => { }); } catch (e) { } ctx = null; for (const k in last) delete last[k]; for (const k in fat) delete fat[k]; voices = 0; audio(); if (ctx) unlock(ctx); }
function revive(fromGesture) {
  if (!ctx || ctx.state === 'running' || reviving) return;
  if (ctx.state === 'closed') { if (fromGesture) rebuild(); return; }
  reviving = true; if (fromGesture) unlock(ctx);
  const p = ctx.resume(); const done = () => { reviving = false; if (fromGesture && ctx && ctx.state !== 'running') rebuild(); };
  if (p && p.then) Promise.race([p, new Promise(r => setTimeout(r, 400))]).then(done, done); else done();
}
if (typeof document !== 'undefined') {
  for (const t of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(t, () => revive(true), { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revive(false); });
  addEventListener('pageshow', () => revive(false)); addEventListener('focus', () => revive(false));
}
// play(name, {amt, pan, short, i, dir, tier, gap, at})
export function play(name, p = {}) {
  const r = R[name]; const c = audio(); if (!r || !c) return;
  const now = c.currentTime, gap = p.gap ?? .05;
  if (last[name] && now - last[name] < gap) return;
  // fatigue: quick repeats (< 0.6 s apart) build it up, a pause lets it recover; recipes use it to soften their low base
  const since = last[name] ? now - last[name] : 9; const f0 = Math.max(0, (fat[name] || 0) - since * 1.2);
  fat[name] = since < .6 ? Math.min(1, f0 + .35) : f0; p = { ...p, fat: fat[name] };
  last[name] = now;
  if (voices > 10) return; voices++; setTimeout(() => voices--, 700);
  const strength = p.amt == null ? 0 : (p.amt - .5) * 6;      // ±3 dB with strength
  const g = c.createGain(); g.gain.value = (CAL[name] || 1) * db((p.tier ? TIER[p.tier] - TIER[r.tier] : 0) + strength + (r.steady ? rnd(-.4, .4) : rnd(-1.5, 1.5)) + (p.short ? -2 : 0));
  g.connect(pan(c, bus, p.pan || 0));
  const vary = c.createGain(); vary.connect(g);
  try { r.fn(c, vary, now + .005 + (p.at || 0), p); } catch (e) { }
}
// haptics: Android vibrates; iPhone has no vibrate API, but since iOS 18 toggling a native
// <input type="checkbox" switch> plays the system tick, and Safari only allows it inside a user gesture.
// So on iPhone we tick at once when the page still holds the gesture, otherwise on the very next touch.
let swLabel = null, hapticArmed = false;
function iosTick() {
  if (!swLabel) { if (!document.body) return;
    const id = 'hapticSwitch', inp = document.createElement('input'); inp.type = 'checkbox'; inp.setAttribute('switch', ''); inp.id = id;
    swLabel = document.createElement('label'); swLabel.htmlFor = id; swLabel.setAttribute('aria-hidden', 'true');
    for (const el of [inp, swLabel]) { el.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;opacity:0;pointer-events:none'; el.tabIndex = -1; document.body.appendChild(el); } }
  swLabel.click();
}
const canVibrate = () => typeof navigator.vibrate === 'function';
export const haptic = (ms, strong = false) => {
  if (canVibrate()) { try { navigator.vibrate(ms); } catch (e) { } return; }
  if (!strong) return;                     // light ticks stay Android-only, so iPhones don't tick on every crackle
  const ua = navigator.userActivation;
  if (!ua || ua.isActive) iosTick(); else hapticArmed = true;
};
for (const ev of ['pointerdown', 'pointerup', 'touchend'])
  addEventListener(ev, () => { if (hapticArmed) { hapticArmed = false; iosTick(); } }, { capture: true, passive: true });

// ---------- calibration (run in a browser: renders every recipe offline and measures it) ----------
export async function measure(name, p = { amt: .5 }, runs = 8) {
  const r = R[name]; const SR = 44100, N = SR * 1.6; let tot = 0; let peak = 0;
  for (let k = 0; k < runs; k++) {
    const oc = new OfflineAudioContext(2, N, SR); const g = oc.createGain(); g.gain.value = (CAL[name] || 1); g.connect(oc.destination);
    r.fn(oc, g, 0.01, p); const buf = await oc.startRendering();
    // K-weighting (approx) then 400 ms momentary max
    const kc = new OfflineAudioContext(2, N, SR); const s = kc.createBufferSource(); s.buffer = buf;
    chain(s, biq(kc, 'highshelf', 1500, .7, 4), biq(kc, 'highpass', 38, .5), kc.destination); s.start(); const y = await kc.startRendering();
    const L = y.getChannelData(0), Rr = y.getChannelData(1), W = SR * .4 | 0; let acc = 0, m = 0;
    for (let i = 0; i < L.length; i++) { acc += L[i] * L[i] + Rr[i] * Rr[i]; if (i >= W) acc -= L[i - W] * L[i - W] + Rr[i - W] * Rr[i - W]; if (i >= W - 1 && acc / W > m) m = acc / W; }
    const raw = buf.getChannelData(0); for (const v of raw) peak = Math.max(peak, Math.abs(v));
    tot += m;
  }
  return { lufs: -0.691 + 10 * Math.log10(tot / runs + 1e-12), peak: 20 * Math.log10(peak + 1e-9) };
}
export async function calibrate() { // returns a new CAL table hitting each tier
  const out = {};
  // two limits: loudness hits the tier target, and peaks stay under the tier's ceiling,
  // because very short clicks sound louder than a 400 ms loudness window says
  for (const name of Object.keys(R)) { const save = CAL[name]; CAL[name] = 1; const { lufs, peak } = await measure(name); CAL[name] = save;
    const t = R[name].tier; out[name] = +Math.min(db(TIER[t] - lufs), db(PEAK[t] - peak)).toFixed(4); }
  return out;
}
