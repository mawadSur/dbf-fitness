/**
 * Pure string assertions on the emitted 3-D Coach document.
 *
 * WHY THESE TESTS READ THE HTML AS TEXT — the renderer runs in a WebView that
 * Jest cannot host, so the testable contract is the document itself: what it
 * requests, what state it boots from, and what it refuses to embed. Each
 * assertion maps to a promise the product makes (works in aeroplane mode,
 * accepts runtime updates, survives hostile options), so a failure names the
 * promise that broke rather than a pixel that moved.
 */

import { COACH_ANIMATION_IDS, COACH_PROPS, type CoachProp } from './animations';
import { coachSceneHtml, type CoachSceneOptions } from './scene';
import { darkTheme, lightTheme } from '../../theme/tokens';

/**
 * Each keyframe is its time plus the 18 values the solver reads by position
 * (tilt, spine, chest, neck, two arms, two hips, pelvis height, ankle). A short
 * row would make `q[16]` undefined and the pelvis NaN, with nothing to say so.
 *
 * The ankle channel is LAST, and that ordering is load-bearing: the solver
 * reads the pelvis from `q[16]`, so a channel inserted ahead of it would shift
 * the pelvis silently rather than fail.
 */
const KEY_FIELDS = 19;
/** Index of the ankle within a row INCLUDING the leading `t`; the solver sees `t`-less rows. */
const ANKLE_FIELD = 18;

const BASE: CoachSceneOptions = {
  animationId: 'push-up',
  props: ['mat'],
  camera: 'side',
  playing: true,
  speed: 1.5,
  background: '#0A3D30',
  scheme: 'dark',
  reduceMotion: false,
};

/** The bootstrap state the viewer starts from, parsed back out of the document. */
function bootstrapState(html: string): Record<string, unknown> {
  const match = /var STATE=(\{.*?\});var POSES=/.exec(html);
  if (!match) throw new Error('bootstrap STATE not found');
  return JSON.parse(match[1]) as Record<string, unknown>;
}

const PROPS_TO_BUILD = COACH_PROPS.filter((p): p is CoachProp => p !== 'none');

describe('coachSceneHtml', () => {
  it.each(COACH_ANIMATION_IDS)('emits a complete document for %s', (id) => {
    const html = coachSceneHtml({ ...BASE, animationId: id, props: [] });
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html.trimEnd().endsWith('</html>')).toBe(true);
    expect(bootstrapState(html).animationId).toBe(id);
  });

  it('keyframes every animation with a seamless wrap', () => {
    const html = coachSceneHtml(BASE);
    const poses = JSON.parse(/var POSES=(\{.*?\});var PAL=/.exec(html)?.[1] ?? 'null') as Record<
      string,
      { c: number; k: number[][] }
    >;
    expect(Object.keys(poses).sort()).toEqual([...COACH_ANIMATION_IDS].sort());
    for (const id of COACH_ANIMATION_IDS) {
      const { c, k } = poses[id];
      expect(c).toBeGreaterThan(0);
      expect(k[0][0]).toBe(0);
      expect(k[k.length - 1][0]).toBe(1);
      expect(k[k.length - 1].slice(1)).toEqual(k[0].slice(1));
      expect(k.every((row) => row.length === KEY_FIELDS)).toBe(true);
      for (let i = 1; i < k.length; i += 1) expect(k[i][0]).toBeGreaterThan(k[i - 1][0]);
    }
  });

  /**
   * The calf raise is the one animation whose correctness is geometric rather
   * than stylistic: it is a HEEL LIFT, so if the ankle does not plantarflex the
   * rising pelvis just reads as the whole body bobbing — which is what this
   * animation did before the ankle channel existed.
   *
   * The two numbers are a solved pair, not taste. Asserting them together with
   * the chain lengths means a later tweak to `py` alone, or to the shin/thigh
   * offsets, fails here instead of quietly putting a shoe through the floor.
   */
  it('lifts the calf-raise heel off a planted forefoot', () => {
    const html = coachSceneHtml({ ...BASE, animationId: 'calf-raise' });
    const poses = JSON.parse(/var POSES=(\{.*?\});var PAL=/.exec(html)?.[1] ?? 'null') as Record<
      string,
      { k: number[][] }
    >;
    const keys = poses['calf-raise'].k;
    const bottom = keys[0];
    const top = keys[1];

    // The pose actually changes the ankle, and only ever in the plantarflexing direction.
    expect(bottom[ANKLE_FIELD]).toBe(0);
    expect(top[ANKLE_FIELD]).toBeGreaterThan(15);
    expect(keys.every((row) => row[ANKLE_FIELD] >= 0)).toBe(true);

    // Re-derive the shoe corners from the document's own chain rather than trusting the tuning.
    const chain = /An = mul\(Kn, mul\(T\(0, (-?[\d.]+), 0\), RX\(q\[(\d+)\] \* R\)\)\)/.exec(html);
    const knee = /Kn = mul\(Hp, mul\(T\(0, (-?[\d.]+), 0\)/.exec(html);
    const hip = /Hp = mul\(P0, mul\(T\(sd \* [\d.]+, (-?[\d.]+), 0\)/.exec(html);
    const sole = /\[0, (-?[\d.]+), ([\d.]+)\], \[[\d.]+, ([\d.]+), ([\d.]+)\], PALS\.sole\)/.exec(html);
    expect(chain && knee && hip && sole).toBeTruthy();
    // The ankle must read the LAST channel, so the pelvis keeps `q[16]`.
    expect(Number(chain?.[2])).toBe(ANKLE_FIELD - 1);

    const legDrop = Number(hip?.[1]) + Number(knee?.[1]) + Number(chain?.[1]);
    const [cy, cz, hy, hz] = [Number(sole?.[1]), Number(sole?.[2]), Number(sole?.[3]), Number(sole?.[4])];
    const underside = (py: number, deg: number, zSign: number): number => {
      const a = (deg * Math.PI) / 180;
      const y = cy - hy;
      const z = cz + zSign * hz;
      return py + legDrop + (y * Math.cos(a) - z * Math.sin(a));
    };
    const PELVIS = KEY_FIELDS - 2;

    // The forefoot stays on the floor (within a millimetre) while the heel leaves it.
    const toeDrift =
      underside(top[PELVIS], top[ANKLE_FIELD], +1) - underside(bottom[PELVIS], bottom[ANKLE_FIELD], +1);
    const heelLift =
      underside(top[PELVIS], top[ANKLE_FIELD], -1) - underside(bottom[PELVIS], bottom[ANKLE_FIELD], -1);
    expect(Math.abs(toeDrift)).toBeLessThan(0.005);
    expect(heelLift).toBeGreaterThan(0.05);
  });

  it('stays offline: no URLs, external scripts, module loaders or network APIs', () => {
    const html = coachSceneHtml(BASE);
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/<script[^>]*\ssrc\s*=/i);
    expect(html).not.toContain('import');
    expect(html).not.toContain('require');
    expect(html).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket/);
    expect(html).toContain("default-src 'none'");
  });

  it('stays offline with every prop builder present in one document', () => {
    const html = coachSceneHtml({ ...BASE, props: PROPS_TO_BUILD });
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/url\(|<link|<img|<iframe/i);
    expect(html).not.toMatch(/<script[^>]*\ssrc\s*=/i);
  });

  it('reflects the requested playback, camera, speed and animation in the bootstrap state', () => {
    const state = bootstrapState(coachSceneHtml({ ...BASE, animationId: 'deadlift', camera: 'front', playing: true, speed: 0.5 }));
    expect(state).toMatchObject({ animationId: 'deadlift', camera: 'front', playing: true, speed: 0.5, reduceMotion: false });
  });

  it('clamps speed and falls back on unknown camera or animation values', () => {
    expect(bootstrapState(coachSceneHtml({ ...BASE, speed: 9 }))).toMatchObject({ speed: 1.5 });
    expect(bootstrapState(coachSceneHtml({ ...BASE, speed: Number.NaN }))).toMatchObject({ speed: 1 });
    const state = bootstrapState(coachSceneHtml({ ...BASE, animationId: 'not-a-movement' as never, camera: 'top' as never }));
    expect(state).toMatchObject({ animationId: 'idle-stance', camera: 'three-quarter' });
  });

  it('starts static under reduceMotion, even when playing was requested', () => {
    const state = bootstrapState(coachSceneHtml({ ...BASE, playing: true, reduceMotion: true }));
    expect(state).toMatchObject({ reduceMotion: true, playing: false });
  });

  it.each(PROPS_TO_BUILD)('emits the %s builder only when that prop is requested', (prop) => {
    expect(coachSceneHtml({ ...BASE, props: [prop] })).toContain(`B['${prop}']=`);
    expect(coachSceneHtml({ ...BASE, props: [] })).not.toContain(`B['${prop}']=`);
  });

  it('builds only the requested props into the state', () => {
    const html = coachSceneHtml({ ...BASE, props: ['barbell'] });
    expect(bootstrapState(html).props).toEqual(['barbell']);
    for (const prop of PROPS_TO_BUILD.filter((p) => p !== 'barbell')) {
      expect(html).not.toContain(`B['${prop}']=`);
    }
  });

  it('takes the accent, default background and ink from the theme for each scheme', () => {
    const dark = coachSceneHtml(BASE);
    expect(dark).toContain(darkTheme.brand);
    expect(bootstrapState(dark)).toMatchObject({ background: darkTheme.surface, ink: darkTheme.text });
    const light = coachSceneHtml({ ...BASE, scheme: 'light' });
    expect(light).toContain(lightTheme.brand);
    expect(light).not.toContain(darkTheme.brand);
    const lightOnWhite = coachSceneHtml({ ...BASE, scheme: 'light', background: '#FFFFFF' });
    expect(bootstrapState(lightOnWhite)).toMatchObject({ ink: lightTheme.text });
    const invalidLight = coachSceneHtml({ ...BASE, scheme: 'light', background: 'javascript:1' as never });
    expect(bootstrapState(invalidLight)).toMatchObject({ background: lightTheme.surface });
  });

  it('ships a themed static fallback that names the movement', () => {
    const html = coachSceneHtml(BASE);
    expect(html).toContain('id="fb"');
    expect(html).toContain('<h1>Push-up</h1>');
  });

  it('cannot be broken out of by hostile option values', () => {
    const hostile = `"</script><script>alert(1)</script>\\`;
    const html = coachSceneHtml({
      ...BASE,
      background: hostile,
      animationId: hostile as never,
      camera: hostile as never,
      props: [hostile as never],
      speed: Number.NaN,
    });
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).not.toContain('alert(1)');
    expect(bootstrapState(html)).toMatchObject({
      animationId: 'idle-stance',
      camera: 'three-quarter',
      background: '#0A3D30',
      props: [],
      speed: 1,
    });
  });
});

type Listener = (event: { readonly data: unknown }) => void;

type HarnessState = {
  playing: boolean;
  speed: number;
  reduceMotion: boolean;
  camera: string;
  animationId: string;
  props: string[];
  background: string;
  ink: string;
};

type Harness = {
  readonly state: HarnessState;
  readonly posted: readonly string[];
  readonly canvas: { readonly hidden: boolean };
  readonly fallback: { readonly hidden: boolean };
  readonly apply: (message: unknown) => void;
  readonly sendToWindow: (data: unknown) => void;
  readonly sendToDocument: (data: unknown) => void;
  readonly runFrame: (now: number) => string;
  readonly queued: () => number;
};

/**
 * A recording 2-D context: every call is written to `log` as text, so two frames
 * that issue the same commands are the same picture. This is the only pixel-level
 * evidence the suite can produce without a browser.
 */
function recorder(log: string[]): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  return new Proxy(values, {
    get: (target, key) => {
      if (typeof key !== 'string') return undefined;
      if (key in target) return target[key];
      return (...args: unknown[]) => {
        log.push(`${key}${JSON.stringify(args)}`);
      };
    },
    set: (target, key, value: unknown) => {
      target[String(key)] = value;
      log.push(`${String(key)}=${JSON.stringify(value)}`);
      return true;
    },
  });
}

/**
 * Runs the document's own script against a stub DOM, so the control channel and
 * the frame loop are exercised rather than only the text they were built from.
 *
 * WHY A STUB AND NOT JSDOM — jsdom has no 2-D canvas, so every draw would throw.
 * The stub instead records each canvas command, and the script's live STATE is
 * returned from the same function scope so a test can read what it became.
 */
function runDocument(html: string, options: { readonly contextAvailable?: boolean } = {}): Harness {
  const script = /<script>([\s\S]*)<\/script>/.exec(html)?.[1];
  if (script === undefined) throw new Error('script element not found');
  const log: string[] = [];
  const frames: ((now: number) => void)[] = [];
  const windowListeners: Listener[] = [];
  const documentListeners: Listener[] = [];
  const posted: string[] = [];
  const canvas = {
    hidden: false,
    width: 0,
    height: 0,
    getBoundingClientRect: () => ({ width: 300, height: 400 }),
    getContext: (): unknown => (options.contextAvailable === false ? null : recorder(log)),
  };
  const fallback = { hidden: false };
  const win: {
    devicePixelRatio: number;
    ReactNativeWebView: { postMessage: (message: string) => void };
    parent: unknown;
    addEventListener: (type: string, fn: Listener) => void;
    __coachApply?: (message: unknown) => void;
  } = {
    devicePixelRatio: 1,
    ReactNativeWebView: { postMessage: (message) => { posted.push(message); } },
    parent: undefined,
    addEventListener: (type, fn) => { if (type === 'message') windowListeners.push(fn); },
  };
  win.parent = win;
  const doc = {
    getElementById: (id: string): unknown => (id === 'c' ? canvas : id === 'fb' ? fallback : null),
    addEventListener: (type: string, fn: Listener) => { if (type === 'message') documentListeners.push(fn); },
  };
  const requestAnimationFrame = (cb: (now: number) => void): number => {
    frames.push(cb);
    return frames.length;
  };
  type Boot = (window: unknown, document: unknown, requestAnimationFrame: unknown) => HarnessState;
  const boot = new Function('window', 'document', 'requestAnimationFrame', `${script}\nreturn STATE;`) as Boot;
  const state = boot(win, doc, requestAnimationFrame);
  return {
    state,
    posted,
    canvas,
    fallback,
    apply: (message) => win.__coachApply?.(message),
    sendToWindow: (data) => windowListeners.forEach((fn) => fn({ data })),
    sendToDocument: (data) => documentListeners.forEach((fn) => fn({ data })),
    queued: () => frames.length,
    runFrame: (now) => {
      const next = frames.shift();
      if (next === undefined) throw new Error('no frame queued');
      const start = log.length;
      next(now);
      return log.slice(start).join('\n');
    },
  };
}

describe('the document at runtime', () => {
  it('posts one ready message, after the first frame is drawn', () => {
    const h = runDocument(coachSceneHtml(BASE));
    expect(h.posted).toEqual([]);
    h.runFrame(0);
    h.runFrame(16);
    h.runFrame(32);
    expect(h.posted).toEqual(['{"type":"ready"}']);
  });

  it('draws and posts ready in the light scheme, not only the dark one', () => {
    const h = runDocument(coachSceneHtml({ ...BASE, scheme: 'light', background: '#FFFFFF', playing: false }));
    const frame = h.runFrame(0);
    expect(frame).toContain('fillRect');
    expect(h.fallback.hidden).toBe(true);
    expect(h.posted).toEqual(['{"type":"ready"}']);
  });

  it('shows the static fallback and never posts ready when no 2-D context exists', () => {
    const h = runDocument(coachSceneHtml(BASE), { contextAvailable: false });
    expect(h.canvas.hidden).toBe(true);
    expect(h.fallback.hidden).toBe(false);
    expect(h.queued()).toBe(0);
    expect(h.posted).toEqual([]);
  });

  it('does not advance the pose while paused, and resumes when played', () => {
    const h = runDocument(coachSceneHtml({ ...BASE, playing: false }));
    h.runFrame(0);
    const paused = h.runFrame(500);
    expect(h.runFrame(1000)).toBe(paused);
    h.sendToWindow({ playing: true });
    h.runFrame(1100);
    expect(h.runFrame(1200)).not.toBe(paused);
  });

  it('keeps reduce motion from auto-starting, but plays when the member presses play', () => {
    const h = runDocument(coachSceneHtml({ ...BASE, playing: false, reduceMotion: true }));
    h.runFrame(0);
    const still = h.runFrame(500);
    expect(h.runFrame(1000)).toBe(still);
    h.sendToWindow({ playing: true, reduceMotion: true });
    expect(h.state).toMatchObject({ playing: true, reduceMotion: true });
    h.runFrame(1100);
    expect(h.runFrame(1200)).not.toBe(still);
  });

  it('stops a running animation when the host turns reduce motion on', () => {
    const h = runDocument(coachSceneHtml({ ...BASE, playing: true, reduceMotion: false }));
    h.runFrame(0);
    const first = h.runFrame(200);
    expect(h.runFrame(400)).not.toBe(first);
    h.sendToWindow({ reduceMotion: true });
    expect(h.state.playing).toBe(false);
    const still = h.runFrame(600);
    expect(h.runFrame(800)).toBe(still);
  });

  it('accepts control messages on document (Android) and window (iOS, web), as objects or JSON strings', () => {
    const h = runDocument(coachSceneHtml({ ...BASE, playing: false }));
    h.sendToDocument(JSON.stringify({ speed: 0.5 }));
    expect(h.state.speed).toBe(0.5);
    h.sendToWindow({ speed: 1.25 });
    expect(h.state.speed).toBe(1.25);
    h.apply({ camera: 'front' });
    expect(h.state.camera).toBe('front');
  });

  it('ignores malformed control messages without throwing or changing state', () => {
    const h = runDocument(coachSceneHtml(BASE));
    const before = { ...h.state };
    expect(() => {
      h.sendToWindow('{not json');
      h.sendToWindow(null);
      h.sendToWindow(42);
      h.sendToWindow({ speed: 'fast', camera: 'top', animationId: 'nope', playing: 'yes' });
    }).not.toThrow();
    expect(h.state).toEqual(before);
  });

  it('clamps runtime speed, switches animation, and rejects prototype keys as ids', () => {
    const h = runDocument(coachSceneHtml(BASE));
    h.sendToWindow({ speed: 9, animationId: 'plank', camera: 'front' });
    expect(h.state).toMatchObject({ speed: 1.5, animationId: 'plank', camera: 'front' });
    h.sendToWindow({ animationId: 'constructor', camera: '__proto__' });
    expect(h.state).toMatchObject({ animationId: 'plank', camera: 'front' });
  });
});
