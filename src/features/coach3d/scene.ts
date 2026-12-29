/**
 * The self-contained 3D Coach Haleem renderer, emitted as one HTML document.
 *
 * WHY A SOFTWARE RASTERISER ON A 2-D CANVAS, NOT WEBGL — a WebView can lose its
 * GL context under memory pressure and never recover, some Android WebViews
 * have no working shader compiler, and an iframe without `allow-scripts` cannot
 * create a GL context at all. `getContext('2d')` has none of those failures, so
 * the figure is a perspective projection with a painter's-algorithm sort and
 * per-face Lambert shading, at a few hundred faces that holds 60 fps.
 *
 * WHY NO NETWORK IS POSSIBLE, NOT JUST UNUSED — the viewer must work in
 * aeroplane mode, so the document carries a Content-Security-Policy of
 * `default-src 'none'`: the browser refuses any request the script might make.
 * The test suite also asserts the output holds no URL and no module loader.
 *
 * WHY POSES ARE JOINT ANGLES, GROUNDED AUTOMATICALLY — a movement is written as
 * angles at a few keys ("hips 90, knee 84, torso 28"), and the solver lowers the
 * body until its lowest contact touches the floor. Hand-placing the pelvis for
 * every key was rejected: it drifts the moment a proportion changes and cannot
 * keep a push-up's hands planted. Jumps use an explicit pelvis height instead,
 * because an automatic floor would cancel the jump.
 *
 * WHY PROP BUILDERS SHIP ONLY WHEN REQUESTED — a barbell movement must not carry
 * the cable-stack or pull-up-bar geometry. The cost is that a runtime
 * `animationId` change keeps the props the document was built with, so the host
 * remounts the viewer when the equipment set changes. A prop with no builder is
 * skipped rather than crashing.
 *
 * WHY ONE CONTROL ENTRY POINT — React Native delivers `postMessage` to `window`
 * on iOS and to `document` on Android, and a web iframe to `window`. One `apply`
 * fed by all three keeps the host identical per platform, and a repeated partial
 * message changes nothing.
 */

import {
  COACH_ANIMATIONS,
  COACH_ANIMATION_IDS,
  COACH_PROPS,
  getCoachAnimation,
  isCoachAnimationId,
  type CoachAnimationId,
  type CoachCamera,
  type CoachProp,
} from './animations';
import { darkTheme, lightTheme } from '../../theme/tokens';

export type CoachSceneOptions = {
  readonly animationId: CoachAnimationId;
  readonly props: readonly CoachProp[];
  readonly camera: CoachCamera;
  readonly playing: boolean;
  readonly speed: number;
  readonly background: string;
  readonly scheme: 'light' | 'dark';
  readonly reduceMotion: boolean;
};

/** Pose keys: degrees for angles, metres for the pelvis height. Missing fields are zero. */
type Arm = readonly [flex: number, abduction: number, elbow: number];
type Leg = readonly [hipFlex: number, hipAbduction: number, knee: number];
type Pose = {
  readonly t: number;
  readonly tilt?: number;
  readonly sp?: number;
  readonly ch?: number;
  readonly nk?: number;
  readonly s?: Arm;
  readonly sl?: Arm;
  readonly sr?: Arm;
  readonly h?: Leg;
  readonly hl?: Leg;
  readonly hr?: Leg;
  readonly py?: number;
  /**
   * Ankle plantarflexion in degrees — the forefoot rotating DOWN relative to
   * the shin. Needed because the leg chain is otherwise hip → knee → ankle with
   * the ankle a pure translation, so the shoe stays rigidly parallel to the
   * shin and a rising pelvis reads as the whole body bobbing. A calf raise is
   * exactly the pose this models: pair it with `py` so the forefoot stays
   * planted while the heel and the body lift off it.
   *
   * Applied AFTER the ankle translation in `fk`, which leaves the ankle's
   * ORIGIN where it was and rotates only the frame. That matters: the ground
   * solver positions the body from `org(An)`, so plantarflexing a foot must not
   * move the joint the solver is standing the athlete on.
   */
  readonly an?: number;
};
type Ground = 'feet' | 'hands' | 'forearm' | 'supine' | 'bench' | 'fixed';
type AnimSpec = { readonly g: Ground; readonly base?: Partial<Pose>; readonly k: readonly Pose[]; readonly rep?: number };

/** Numeric codes keep the mode names out of the document, so a prop name is never a false positive. */
const GROUND_CODE: Readonly<Record<Ground, number>> = { feet: 0, hands: 1, forearm: 2, supine: 3, bench: 4, fixed: 5 };

const SPECS: Readonly<Record<CoachAnimationId, AnimSpec>> = {
  'bodyweight-squat': { g: 'feet', base: { s: [90, 0, 0] }, k: [{ t: 0 }, { t: 0.45, h: [88, 0, 84], sp: 28 }, { t: 0.6, h: [88, 0, 84], sp: 28 }] },
  'push-up': { g: 'hands', k: [{ t: 0, tilt: 66, s: [66, 0, 0] }, { t: 0.5, tilt: 85, s: [55, 0, 150] }] },
  'walking-lunge': {
    g: 'feet',
    base: { s: [10, 0, 20] },
    k: [{ t: 0 }, { t: 0.25, hl: [85, 0, 85], hr: [0, 0, 90] }, { t: 0.5 }, { t: 0.75, hl: [0, 0, 90], hr: [85, 0, 85] }],
  },
  plank: { g: 'forearm', k: [{ t: 0, tilt: 77, s: [77, 0, 90] }, { t: 0.5, tilt: 77, s: [77, 0, 90], ch: 3, nk: -3 }] },
  burpee: {
    g: 'hands',
    k: [
      { t: 0 }, { t: 0.18, h: [88, 0, 84], sp: 40, s: [100, 0, 0] }, { t: 0.4, tilt: 66, s: [66, 0, 0] },
      { t: 0.55, tilt: 85, s: [55, 0, 150] }, { t: 0.7, tilt: 66, s: [66, 0, 0] },
      { t: 0.85, h: [88, 0, 84], sp: 40, s: [100, 0, 0] }, { t: 0.95, s: [175, 8, 0] },
    ],
  },
  'jumping-jack': { g: 'fixed', k: [{ t: 0, py: 0.97 }, { t: 0.5, h: [0, 16, 0], s: [0, 168, 0], py: 1.1 }] },
  'high-knees': { g: 'feet', k: [{ t: 0, hl: [90, 0, 90], sl: [-20, 0, 90], sr: [60, 0, 90] }, { t: 0.5, hr: [90, 0, 90], sr: [-20, 0, 90], sl: [60, 0, 90] }] },
  'mountain-climber': { g: 'hands', base: { tilt: 66, s: [66, 0, 0] }, k: [{ t: 0, hr: [72, 0, 80] }, { t: 0.5, hl: [72, 0, 80] }] },
  'bench-press': { g: 'bench', base: { tilt: -90, h: [-20, 0, 70] }, rep: 0.5, k: [{ t: 0, s: [90, 12, 0] }, { t: 0.5, s: [0, 62, 75] }] },
  'overhead-press': { g: 'feet', k: [{ t: 0, s: [0, 25, 135] }, { t: 0.5, s: [175, 8, 0] }] },
  curl: { g: 'feet', k: [{ t: 0, s: [0, 6, 0] }, { t: 0.5, s: [4, 6, 150] }] },
  row: { g: 'feet', base: { tilt: 60, h: [60, 0, 0], nk: -10 }, k: [{ t: 0, s: [60, 6, 0] }, { t: 0.5, s: [-5, 8, 90] }] },
  deadlift: { g: 'feet', k: [{ t: 0, tilt: 50, h: [70, 0, 20], s: [50, 0, 0], nk: -15 }, { t: 0.5 }, { t: 0.6 }] },
  'pull-up': {
    g: 'fixed',
    base: { h: [0, 0, 15] },
    k: [{ t: 0, py: 1.25, s: [178, 10, 0] }, { t: 0.45, py: 1.83, s: [0, 28, 150] }, { t: 0.6, py: 1.83, s: [0, 28, 150] }],
  },
  'lateral-raise': { g: 'feet', k: [{ t: 0, s: [0, 6, 10] }, { t: 0.5, s: [0, 92, 10] }] },
  'tricep-extension': { g: 'feet', k: [{ t: 0, s: [175, 0, 0] }, { t: 0.5, s: [175, 0, 140] }] },
  crunch: { g: 'supine', base: { tilt: -90, h: [45, 0, 85], s: [100, 20, 120] }, k: [{ t: 0 }, { t: 0.5, sp: 30, ch: 15, nk: -25 }] },
  // py and `an` are solved against each other so the forefoot stays planted rather than sinking
  // through the floor. With no hip or knee flexion the ankle sits at `py - 0.90`, so py 0.97 → 1.03
  // lifts it 6 cm. In the ankle frame the sole's underside is y = -0.082 and its toe edge is
  // z = +0.175 (`bx` takes HALF-extents), so the toe corner tracks
  //   y'(θ) = -0.082·cos θ - 0.175·sin θ,
  // and holding it at its original world height (-0.012) needs 0.082·cos θ + 0.175·sin θ = 0.142,
  // i.e. θ ≈ 22°. The heel corner (z = -0.075) then lands at +0.082 against -0.012 — a 9 cm heel
  // lift over a stationary forefoot, which is what a calf raise actually looks like. Note 32° was
  // the intuitive guess and is wrong: it buries the toe 2 cm in the floor.
  'calf-raise': { g: 'fixed', k: [{ t: 0, py: 0.97, an: 0 }, { t: 0.4, py: 1.03, an: 22 }, { t: 0.6, py: 1.03, an: 22 }] },
  'stretch-reach': { g: 'feet', k: [{ t: 0, s: [0, 4, 0] }, { t: 0.4, s: [178, 4, 0], sp: -12, ch: -6 }, { t: 0.65, s: [178, 4, 0], sp: -12, ch: -6 }] },
  'idle-stance': { g: 'feet', base: { h: [16, 0, 30], s: [24, 6, 80] }, k: [{ t: 0, sp: -1, ch: -1 }, { t: 0.5, sp: 2, ch: 2 }] },
};

/** Builder source per prop. Emitted into the document only when that prop is requested. */
const PROP_SOURCE: Readonly<Record<CoachProp, string>> = {
  none: '',
  mat: "B['mat']=function(o){var s0=o.length;sp(o,I4(),[0,0,0],[0.36,0.006,0.95],PAL.mat);for(var i=s0;i<o.length;i++)o[i].g=1;};",
  dumbbells: "B['dumbbells']=function(o,J){J.hand.forEach(function(h){dumb(o,h,0.22);});};",
  dumbbell: "B['dumbbell']=function(o,J){dumb(o,mid(J.hand[0],J.hand[1]),0.22);};",
  barbell:
    "B['barbell']=function(o,J){var c=mid(J.hand[0],J.hand[1]);tb(o,add(c,[-0.8,0,0]),add(c,[0.8,0,0]),0.014,0.014,PAL.chrome);[-0.64,0.64].forEach(function(x){tb(o,add(c,[x-0.03,0,0]),add(c,[x+0.03,0,0]),0.2,0.2,PAL.iron);});};",
  kettlebell:
    "B['kettlebell']=function(o,J){var a=J.hand[0],b=J.hand[1],top=add(mid(a,b),[0,0.1,0]);sp(o,I4(),add(mid(a,b),[0,-0.14,0]),[0.12,0.12,0.12],PAL.iron);tb(o,a,top,0.018,0.018,PAL.chrome);tb(o,top,b,0.018,0.018,PAL.chrome);};",
  bench:
    "B['bench']=function(o){bx(o,I4(),[0,0.44,0],[0.22,0.035,0.7],PAL.pad);[-0.18,0.18].forEach(function(x){[-0.6,0.6].forEach(function(z){tb(o,[x,0.41,z],[x,0,z],0.025,0.025,PAL.iron);});});};",
  'pull-up-bar':
    "B['pull-up-bar']=function(o){[-0.75,0.75].forEach(function(x){tb(o,[x,0,0],[x,2.25,0],0.025,0.025,PAL.chrome);});tb(o,[-0.75,2.25,0],[0.75,2.25,0],0.022,0.022,PAL.chrome);};",
  'cable-stack':
    "B['cable-stack']=function(o,J){var p=[-1.1,2.1,-0.6];tb(o,[-1.1,0,-0.6],p,0.05,0.05,PAL.iron);sp(o,I4(),p,[0.07,0.07,0.07],PAL.chrome);tb(o,add(p,[0,-0.05,0]),J.hand[1],0.008,0.008,PAL.silver);};",
  box: "B['box']=function(o){bx(o,I4(),[0,0.3,0.7],[0.3,0.3,0.3],PAL.wood);};",
};

/** Coach Haleem's fixed look from the brief; only the brand accent follows the scheme. */
const PALETTE = {
  skin: '#B07B52', shorts: '#202327', vest: '#16181B', trainer: '#2A2D31', sole: '#D8DCE0', beard: '#2B2B2E',
  grey: '#8E9196', silver: '#C9CDD2', cap: '#1F2023', cream: '#E8E2D4', eye: '#1A1410', iron: '#2B2E33',
  chrome: '#9AA0A6', mat: '#3A3F45', pad: '#3A3F45', wood: '#3A3F45',
} as const;

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/**
 * Flattens a spec to `[t, tilt, sp, ch, nk, L(3), R(3), hipL(3), hipR(3), py, an]`,
 * with the wrap key appended at t=1.
 *
 * `an` is appended LAST deliberately. The in-document `fk()` indexes this row
 * positionally after dropping `t`, and reads `q[16]` for the fixed-mode pelvis
 * height — so `py` has to keep its slot. Appending rather than inserting also
 * means the interpolator needs no change: it lerps `j = 1 .. a.length`, so it
 * picks up a new trailing channel for free.
 */
function expandSpec(spec: AnimSpec): readonly (readonly number[])[] {
  const round = (n: number): number => Math.round(n * 100) / 100;
  const rows = spec.k.map((key) => {
    const p = { ...spec.base, ...key };
    const left = p.sl ?? p.s ?? [0, 0, 0];
    const right = p.sr ?? p.s ?? [0, 0, 0];
    const hipL = p.hl ?? p.h ?? [0, 0, 0];
    const hipR = p.hr ?? p.h ?? [0, 0, 0];
    return [p.t, p.tilt ?? 0, p.sp ?? 0, p.ch ?? 0, p.nk ?? 0, ...left, ...right, ...hipL, ...hipR, p.py ?? 0.97, p.an ?? 0].map(round);
  });
  return [...rows, [1, ...rows[0].slice(1)]];
}

function poseData(): Record<string, unknown> {
  return Object.fromEntries(COACH_ANIMATION_IDS.map((id) => {
    const spec = SPECS[id];
    return [id, { c: COACH_ANIMATIONS[id].cycleSeconds, m: GROUND_CODE[spec.g], r: spec.rep ?? 0.5, k: expandSpec(spec) }];
  }));
}

/** Makes any value safe inside a `<script>` element: no `</script>`, no HTML comment openers, no U+2028. */
function toScriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function hexToRgb(hex: string): [number, number, number] {
  const full = hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex;
  return [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

function mixHex(hex: string, target: [number, number, number], amount: number): string {
  const rgb = hexToRgb(hex).map((v, i) => Math.round(v + (target[i] - v) * amount));
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

const RUNTIME = `
  var S = STATE, P = POSES, cv = document.getElementById('c'), fb = document.getElementById('fb');
  var CAM = { 'three-quarter': 0.6, front: 0, side: 1.5707963 }, R = Math.PI / 180, DIST = 4.2, TY = 0.72;
  // TY follows the pelvis so a hanging or lying body stays in frame; the camera target is never fixed.
  var LV = unit([-0.45, 0.62, 0.64]), ctx = null, W = 1, H = 1, dpr = 1, shown = false, last = 0, drag = null;
  var yaw = CAM[S.camera] || 0, pitch = 0.16, phase = 0, anim = P[S.animationId], FL = [];
  var CON = [[['a', 0.08]], [['a', 0.08], ['w', 0.06]], [['a', 0.08], ['e', 0.05]], [['a', 0.08], ['p', 0.13], ['c', 0.13], ['h', 0.12]], [['p', 0.13], ['c', 0.13], ['h', 0.12]]];
  var PALS = PAL;
  function hx(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  for (var pk in PALS) PALS[pk] = hx(PALS[pk]);
  FL = flecks();
  var FLOOR = hx(S.floor);
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function I4() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  function mul(a, b) { var r = [], i, j, k, s; for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) { s = 0; for (k = 0; k < 4; k++) s += a[i * 4 + k] * b[k * 4 + j]; r[i * 4 + j] = s; } return r; }
  function T(x, y, z) { var m = I4(); m[3] = x; m[7] = y; m[11] = z; return m; }
  function RX(a) { var c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1]; }
  function RY(a) { var c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1]; }
  function RZ(a) { var c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  function xf(m, p) { return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]]; }
  function xd(m, p) { return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[4] * p[0] + m[5] * p[1] + m[6] * p[2], m[8] * p[0] + m[9] * p[1] + m[10] * p[2]]; }
  function org(m) { return [m[3], m[7], m[11]]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function scl(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(a) { var l = Math.sqrt(dot(a, a)) || 1; return scl(a, 1 / l); }
  function mid(a, b) { return scl(add(a, b), 0.5); }
  function fk(q, dy) {
    var P0 = mul(T(0, dy, 0), RX(q[0] * R)), Sp = mul(P0, mul(T(0, 0.14, 0), RX(-q[1] * R)));
    var C = mul(Sp, mul(T(0, 0.17, 0), RX(-q[2] * R))), N = mul(C, mul(T(0, 0.22, 0), RX(-q[3] * R)));
    var Hd = mul(N, T(0, 0.1, 0)), arm = [], leg = [], i, sd, o, Sh, E, Wr, d, L, Hp, Kn, An;
    for (i = 0; i < 2; i++) {
      sd = i ? -1 : 1; o = 4 + i * 3;
      Sh = mul(C, mul(T(sd * 0.21, 0.14, 0), mul(RX(-q[o] * R), RZ(sd * q[o + 1] * R))));
      E = mul(Sh, mul(T(0, -0.29, 0), RX(-q[o + 2] * R)));
      Wr = mul(E, T(0, -0.26, 0));
      d = sub(org(Wr), org(E)); L = Math.sqrt(dot(d, d)) || 1;
      arm.push({ S: org(Sh), E: org(E), W: org(Wr), Wf: Wr, Hn: add(org(Wr), scl(d, 0.07 / L)) });
      o = 10 + i * 3;
      Hp = mul(P0, mul(T(sd * 0.11, -0.04, 0), mul(RX(-q[o] * R), RZ(sd * q[o + 1] * R))));
      Kn = mul(Hp, mul(T(0, -0.44, 0), RX(q[o + 2] * R)));
      An = mul(Kn, mul(T(0, -0.42, 0), RX(q[17] * R)));
      leg.push({ H: org(Hp), K: org(Kn), A: org(An), Af: An });
    }
    return { P: org(P0), Pf: P0, C: org(C), Cf: C, Sf: Sp, Hf: Hd, Hd: org(Hd), N: org(N), arm: arm, leg: leg, hand: [arm[0].Hn, arm[1].Hn] };
  }
  function at(J, k) {
    if (k === 'a') return [J.leg[0].A, J.leg[1].A];
    if (k === 'w') return [J.arm[0].W, J.arm[1].W];
    if (k === 'e') return [J.arm[0].E, J.arm[1].E];
    if (k === 'p') return [J.P];
    if (k === 'c') return [J.C];
    return [J.Hd];
  }
  function solve(q, m) {
    if (m === 5) return fk(q, q[16]);
    var j = fk(q, 0), lo = 1e9;
    CON[m].forEach(function (c) { at(j, c[0]).forEach(function (p) { lo = Math.min(lo, p[1] - c[1]); }); });
    return fk(q, (m === 4 ? 0.46 : 0) - lo);
  }
  function pose(k, u) {
    var i = 0, n = k.length, a, b, f, j, q = [];
    while (i < n - 2 && k[i + 1][0] <= u) i++;
    a = k[i]; b = k[i + 1];
    f = b[0] > a[0] ? clamp((u - a[0]) / (b[0] - a[0]), 0, 1) : 0;
    f = f * f * (3 - 2 * f);
    for (j = 1; j < a.length; j++) q.push(a[j] + (b[j] - a[j]) * f);
    return q;
  }
  function quad(o, p, col, ref) {
    var n = unit(cross(sub(p[2], p[0]), sub(p[3], p[1])));
    if (dot(n, sub(mid(p[0], p[2]), ref)) < 0) n = scl(n, -1);
    o.push({ p: p, n: n, c: col });
  }
  function bx(o, M, c, h, col) {
    for (var a = 0; a < 3; a++) {
      var b = (a + 1) % 3, e = (a + 2) % 3;
      for (var s = -1; s <= 1; s += 2) {
        var pts = [];
        for (var k = 0; k < 4; k++) {
          var sb = k === 0 || k === 3 ? -1 : 1, se = k < 2 ? -1 : 1, p = c.slice();
          p[a] += s * h[a]; p[b] += sb * h[b]; p[e] += se * h[e];
          pts.push(xf(M, p));
        }
        quad(o, pts, col, xf(M, c));
      }
    }
  }
  function tb(o, a, b, r0, r1, col) {
    var d = unit(sub(b, a)), u = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(d, u), ref = mid(a, b), j;
    var x0 = [], x1 = [], th = [];
    for (j = 0; j <= 6; j++) th.push(j * Math.PI / 3);
    th.forEach(function (t) {
      var ring = scl(add(scl(u, Math.cos(t)), scl(v, Math.sin(t))), 1);
      x0.push(add(a, scl(ring, r0))); x1.push(add(b, scl(ring, r1)));
    });
    for (j = 0; j < 6; j++) quad(o, [x0[j], x1[j], x1[j + 1], x0[j + 1]], col, ref);
  }
  function sp(o, M, c, r, col, clip) {
    var g = [], i, j, la, lo, q, cc, LAT = 4, LON = 6;
    for (i = 0; i <= LAT; i++) {
      g.push([]); la = Math.PI * i / LAT;
      for (j = 0; j <= LON; j++) { lo = 2 * Math.PI * j / LON; g[i].push([c[0] + r[0] * Math.sin(la) * Math.cos(lo), c[1] + r[1] * Math.cos(la), c[2] + r[2] * Math.sin(la) * Math.sin(lo)]); }
    }
    for (i = 0; i < LAT; i++) for (j = 0; j < LON; j++) {
      q = [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]];
      cc = scl(add(add(q[0], q[1]), add(q[2], q[3])), 0.25);
      if (clip && !clip(cc)) continue;
      quad(o, q.map(function (x) { return xf(M, x); }), col, xf(M, c));
    }
  }
  function flecks() {
    var seed = 7, out = [], i;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (i = 0; i < 40; i++) {
      var az = (rnd() * 2.2) - 1.1, el = -0.15 - rnd() * 0.85, dir = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
      out.push({ d: dir, c: i % 3 === 0 ? PALS.silver : PALS.grey });
    }
    return out;
  }
  function dumb(o, c, len) {
    var ax = [len / 2, 0, 0];
    tb(o, sub(c, ax), sub(c, [len / 2 - 0.03, 0, 0]), 0.04, 0.04, PALS.iron);
    tb(o, add(c, [len / 2 - 0.03, 0, 0]), add(c, ax), 0.04, 0.04, PALS.iron);
    tb(o, sub(c, [len / 2 - 0.03, 0, 0]), add(c, [len / 2 - 0.03, 0, 0]), 0.011, 0.011, PALS.chrome);
  }
  function body(o, J) {
    var a = J.arm, g = J.leg, i, f, u, w, q;
    bx(o, J.Pf, [0, 0.02, 0], [0.17, 0.11, 0.115], PALS.shorts);
    bx(o, J.Sf, [0, 0.03, 0], [0.15, 0.09, 0.11], PALS.vest);
    bx(o, J.Cf, [0, 0.05, 0], [0.195, 0.13, 0.12], PALS.vest);
    bx(o, J.Cf, [0, 0.08, 0.124], [0.07, 0.012, 0.004], PALS.accent);
    tb(o, mid(J.C, J.N), J.Hd, 0.05, 0.056, PALS.skin);
    sp(o, J.Hf, [0, 0, 0], [0.115, 0.125, 0.12], PALS.skin);
    sp(o, J.Hf, [-0.045, 0.02, 0.11], [0.013, 0.013, 0.01], PALS.eye);
    sp(o, J.Hf, [0.045, 0.02, 0.11], [0.013, 0.013, 0.01], PALS.eye);
    sp(o, J.Hf, [0, -0.03, 0.01], [0.136, 0.136, 0.136], PALS.beard, function (c) { return c[1] < 0.01 && c[2] > -0.04; });
    FL.forEach(function (fl) {
      var p = [0.136 * fl.d[0], -0.03 + 0.136 * fl.d[1], 0.01 + 0.136 * fl.d[2]];
      u = unit(cross(fl.d, [0, 1, 0])); w = cross(fl.d, u);
      q = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(function (s) {
        return xf(J.Hf, add(p, add(scl(u, s[0] * 0.011), scl(w, s[1] * 0.011))));
      });
      quad(o, q, fl.c, xf(J.Hf, [0, 0, 0]));
    });
    sp(o, J.Hf, [0, 0.035, -0.005], [0.13, 0.092, 0.13], PALS.cap, function (c) { return c[1] > 0.01; });
    sp(o, J.Hf, [0, 0.035, -0.005], [0.1345, 0.062, 0.1345], PALS.cream, function (c) { return Math.abs(c[0]) > 0.085 && c[1] > 0 && c[1] < 0.07; });
    var brimRef = xf(J.Hf, [0, -0.3, 0]);
    for (i = 0; i < 8; i++) {
      var t0 = -1.3 + i * 2.6 / 8, t1 = -1.3 + (i + 1) * 2.6 / 8;
      quad(o, [xf(J.Hf, [0.128 * Math.sin(t0), 0.03, 0.128 * Math.cos(t0)]), xf(J.Hf, [0.2 * Math.sin(t0), 0.035, 0.2 * Math.cos(t0)]), xf(J.Hf, [0.2 * Math.sin(t1), 0.035, 0.2 * Math.cos(t1)]), xf(J.Hf, [0.128 * Math.sin(t1), 0.03, 0.128 * Math.cos(t1)])], PALS.cap, brimRef);
    }
    for (i = 0; i < 2; i++) {
      tb(o, a[i].S, a[i].E, 0.058, 0.044, PALS.skin);
      sp(o, I4(), a[i].S, [0.068, 0.068, 0.068], PALS.skin);
      sp(o, I4(), a[i].E, [0.044, 0.044, 0.044], PALS.skin);
      tb(o, a[i].E, a[i].W, 0.043, 0.032, PALS.skin);
      bx(o, a[i].Wf, [0, -0.05, 0], [0.034, 0.06, 0.028], PALS.skin);
      tb(o, g[i].H, g[i].K, 0.088, 0.062, PALS.skin);
      tb(o, g[i].H, mid(g[i].H, g[i].K), 0.1, 0.095, PALS.shorts);
      sp(o, I4(), g[i].K, [0.062, 0.062, 0.062], PALS.skin);
      tb(o, g[i].K, g[i].A, 0.062, 0.036, PALS.skin);
      bx(o, g[i].Af, [0, -0.04, 0.05], [0.055, 0.04, 0.12], PALS.trainer);
      bx(o, g[i].Af, [0, -0.07, 0.05], [0.058, 0.012, 0.125], PALS.sole);
    }
  }
  function render(faces) {
    var Vm = mul(RX(pitch), RY(-yaw)), F = 1.9 * Math.min(W, H), cx = W / 2, cy = H * 0.56, list = [];
    function vw(p) { return xf(Vm, [p[0], p[1] - TY, p[2]]); }
    function sc(v) { var d = DIST - v[2]; return d < 0.25 ? null : [cx + F * v[0] / d, cy - F * v[1] / d]; }
    function poly(pts, fill) {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (var k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = S.background; ctx.fillRect(0, 0, W, H);
    var floor = [[-1.6, 0, -1.6], [1.6, 0, -1.6], [1.6, 0, 1.6], [-1.6, 0, 1.6]].map(function (p) { return sc(vw(p)); });
    if (floor.indexOf(null) < 0) poly(floor, 'rgb(' + FLOOR.join(',') + ')');
    var ring = [];
    for (var r = 0; r < 24; r++) ring.push(sc(vw([0.45 * Math.cos(r * Math.PI / 12), 0, 0.45 * Math.sin(r * Math.PI / 12)])));
    if (ring.indexOf(null) < 0) poly(ring, 'rgba(0,0,0,0.22)');
    faces.forEach(function (f) {
      var v = f.p.map(vw), c = scl(v.reduce(function (acc, q) { return add(acc, q); }, [0, 0, 0]), 1 / v.length);
      var nv = xd(Vm, f.n);
      if (dot(nv, [-c[0], -c[1], DIST - c[2]]) <= 0) return;
      var k = 0.42 + 0.58 * Math.max(0, dot(nv, LV));
      var pts = v.map(sc);
      if (pts.indexOf(null) >= 0) return;
      list.push({ z: c[2], g: f.g || 0, pts: pts, rgb: 'rgb(' + f.c.map(function (x) { return Math.round(x * k); }).join(',') + ')' });
    });
    list.sort(function (a, b) { return (b.g - a.g) || (a.z - b.z); });
    list.forEach(function (f) {
      ctx.beginPath(); ctx.moveTo(f.pts[0][0], f.pts[0][1]);
      for (var k = 1; k < f.pts.length; k++) ctx.lineTo(f.pts[k][0], f.pts[k][1]);
      ctx.closePath(); ctx.fillStyle = f.rgb; ctx.fill(); ctx.strokeStyle = f.rgb; ctx.lineWidth = 0.6; ctx.stroke();
    });
  }
  function draw() {
    var u = phase - Math.floor(phase), o = [], J = solve(pose(anim.k, u), anim.m);
    TY = 0.72 + 0.5 * (J.P[1] - 0.97);
    body(o, J);
    S.props.forEach(function (p) { if (B[p]) B[p](o, J); });
    render(o);
  }
  function size() {
    var r = cv.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height); dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  function ready() {
    var m = JSON.stringify({ type: 'ready' });
    try { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(m); } catch (e) { /* host has no bridge */ }
    try { if (window.parent && window.parent !== window) window.parent.postMessage(m, '*'); } catch (e) { /* not framed */ }
  }
  function apply(msg) {
    if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch (e) { return; } }
    if (!msg || typeof msg !== 'object') return;
    if (typeof msg.playing === 'boolean') S.playing = msg.playing;
    if (typeof msg.speed === 'number' && isFinite(msg.speed)) S.speed = clamp(msg.speed, 0.5, 1.5);
    // Reduce motion stops automatic motion; a message that also says playing:true is the member's own press and wins.
    if (typeof msg.reduceMotion === 'boolean') { S.reduceMotion = msg.reduceMotion; if (msg.reduceMotion && typeof msg.playing !== 'boolean') S.playing = false; }
    if (typeof msg.camera === 'string' && Object.prototype.hasOwnProperty.call(CAM, msg.camera) && msg.camera !== S.camera) { S.camera = msg.camera; yaw = CAM[msg.camera]; pitch = 0.16; }
    if (typeof msg.animationId === 'string' && Object.prototype.hasOwnProperty.call(P, msg.animationId) && msg.animationId !== S.animationId) {
      S.animationId = msg.animationId; anim = P[msg.animationId]; phase = 0;
    }
    if (!S.playing) phase = S.reduceMotion ? anim.r : phase;
  }
  function tick(now) {
    try {
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      if (S.playing) phase += dt * S.speed / anim.c;
      draw();
      if (!shown) { shown = true; fb.hidden = true; ready(); }
    } catch (e) { /* one bad frame must not stop the loop */ }
    requestAnimationFrame(tick);
  }
  window.__coachApply = apply;
  window.addEventListener('message', function (e) { apply(e.data); });
  document.addEventListener('message', function (e) { apply(e.data); });
  document.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY }; });
  document.addEventListener('pointermove', function (e) {
    if (!drag) return;
    yaw += (e.clientX - drag.x) * 0.01;
    pitch = clamp(pitch + (e.clientY - drag.y) * 0.006, -0.2, 0.9);
    drag = { x: e.clientX, y: e.clientY };
  });
  function release() { drag = null; }
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', release);
  window.addEventListener('resize', function () { try { size(); } catch (e) { /* keep last size */ } });
  try {
    ctx = cv.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    size();
    phase = S.reduceMotion ? anim.r : 0;
    requestAnimationFrame(tick);
  } catch (e) { cv.hidden = true; }
`;

export function coachSceneHtml(options: CoachSceneOptions): string {
  const animationId: CoachAnimationId = isCoachAnimationId(options.animationId) ? options.animationId : 'idle-stance';
  const requested = new Set<string>(COACH_PROPS);
  const props = [...new Set(options.props)].filter((p): p is CoachProp => requested.has(p));
  const camera: CoachCamera = options.camera === 'front' || options.camera === 'side' ? options.camera : 'three-quarter';
  const speed = Number.isFinite(options.speed) ? Math.min(1.5, Math.max(0.5, options.speed)) : 1;
  const reduceMotion = options.reduceMotion === true;
  const scheme = options.scheme === 'dark' ? 'dark' : 'light';
  const dark = scheme === 'dark';
  const theme = dark ? darkTheme : lightTheme;
  const background = typeof options.background === 'string' && HEX.test(options.background) ? options.background : theme.surface;
  const palette = { ...PALETTE, accent: theme.brand };
  const ink = hexToRgb(background).reduce((sum, v) => sum + v, 0) < 380 ? darkTheme.text : lightTheme.text;
  const floor = mixHex(background, dark ? [255, 255, 255] : [0, 0, 0], 0.08);
  const state = {
    animationId,
    props,
    camera,
    playing: options.playing === true && !reduceMotion,
    speed,
    reduceMotion,
    background,
    floor,
    ink,
  };
  const { label, description } = getCoachAnimation(animationId);
  const safeLabel = escapeHtml(label);
  const safeDescription = escapeHtml(description);
  const builders = props.map((p) => PROP_SOURCE[p]).filter((s) => s.length > 0).join('\n');
  const css = [
    `html,body{margin:0;height:100%;background:${background};overflow:hidden;}canvas{display:block;width:100%;height:100%;touch-action:none;}`,
    `#fb{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:${background};color:${ink};font-family:-apple-system,system-ui,sans-serif;text-align:center;}`,
    '#fb h1{font-size:20px;margin:0 0 8px;}#fb p{font-size:15px;line-height:1.4;margin:0;max-width:420px;opacity:0.9;}#fb[hidden]{display:none;}',
  ].join('');
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">',
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'\">",
    `<style>${css}</style></head><body>`,
    `<canvas id="c" role="img" aria-label="${safeLabel}. ${safeDescription}"></canvas>`,
    `<div id="fb" role="img" aria-label="${safeLabel}. ${safeDescription}"><h1>${safeLabel}</h1><p>${safeDescription}</p></div>`,
    `<script>var STATE=${toScriptJson(state)};var POSES=${toScriptJson(poseData())};var PAL=${toScriptJson(palette)};`,
    `(function () {var B = {};${builders}`,
    RUNTIME,
    '})();</script></body></html>',
  ].join('');
}
