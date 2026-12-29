/**
 * Build-time sync of the MoveKit exercise CATALOGUE (metadata only).
 *
 * WHY THIS IS A SCRIPT AND NOT A RUNTIME FETCH — two separate rules point the
 * same way:
 *
 *  1. MoveKit's own integration rule is that the shipped app, and any backend
 *     behind it, never call the MoveKit API; they read what an importer wrote
 *     (`.claude/skills/movekit/SKILL.md`). So the 711-exercise catalogue is
 *     fetched HERE, at author time, and committed as a plain JSON asset that
 *     Metro bundles. The app then works offline, on a plane, in a gym
 *     basement, with zero network dependency and zero cold-start latency.
 *  2. It keeps the licence boundary legible. `https://movekit.com/catalog.json`
 *     and `GET /v1/exercises` publish their DATA under CC BY 4.0 — free to
 *     redistribute with attribution — while the note on the same payload says
 *     the media on `previews.movekit.com` is "for local development, staging
 *     and evaluation only". This script therefore copies the metadata and
 *     DELIBERATELY DROPS every preview URL, so no shipped code can reach for
 *     one by accident. Licensed media arrives by a different road entirely:
 *     `movekit/import.mjs`, whose output is wired up in
 *     `src/features/movekit/licensedPack.ts`.
 *
 * The attribution CC BY 4.0 requires is carried in the generated file's own
 * `license` block and rendered in the app by `MoveKitAttribution`.
 *
 * Run it from the project root:
 *
 *   npm run movekit:catalog
 *
 * It rewrites `src/features/movekit/data/catalog.json`. Re-run it after MoveKit
 * publishes new exercises; the diff is reviewable because the rows are sorted
 * by slug and the keys are written in a fixed order.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const API_URL = 'https://api.movekit.com/v1/exercises';
const PROJECT_ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(PROJECT_ROOT, 'src', 'features', 'movekit', 'data', 'catalog.json');

/**
 * `access=all` is what makes this the WHOLE library rather than only what the
 * account owns. With no key, `licensed` (the default) returns just the twelve
 * sample exercises; `all` returns those plus a locked summary of every other
 * one, which is exactly the browsable catalogue this app wants. The skill
 * documents it as working with or without a key.
 */
const ACCESS = 'all';
/** The OpenAPI document caps `limit` at 100, so the cursor does the rest. */
const PAGE_LIMIT = 100;
/** Give up rather than loop forever if the cursor ever stops advancing. */
const MAX_PAGES = 50;
const REQUEST_TIMEOUT_MS = 60_000;
/** 429/503 are the two documented retryable codes. */
const RETRYABLE_STATUS = new Set([429, 503]);
const MAX_RETRIES = 4;

/** One row as the API sends it. Only the fields this script keeps are typed. */
type ApiExercise = {
  id?: unknown;
  slug?: unknown;
  name?: unknown;
  aliases?: unknown;
  primaryMuscles?: unknown;
  secondaryMuscles?: unknown;
  equipment?: unknown;
  implementsNeeded?: unknown;
  movementPattern?: unknown;
  difficulty?: unknown;
  durationSeconds?: unknown;
  description?: unknown;
  instructions?: unknown;
  commonMistakes?: unknown;
  access?: unknown;
  purchase?: { exerciseUrl?: unknown; packs?: unknown } | null;
};

type ApiPage = {
  data?: unknown;
  page?: { nextCursor?: unknown; total?: unknown } | null;
  error?: { code?: unknown; message?: unknown; nextAction?: unknown };
};

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(asString).filter((entry): entry is string => entry !== null);
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * One page, with the documented retry behaviour: wait out `Retry-After` plus a
 * little jitter on 429/503, and stop with the API's own `code`/`nextAction` on
 * anything else.
 */
async function fetchPage(cursor: string | null): Promise<ApiPage> {
  const url = new URL(API_URL);
  // "Every other parameter must be identical" when a cursor is passed, so the
  // filter params are set the same way on every page.
  url.searchParams.set('access', ACCESS);
  url.searchParams.set('limit', String(PAGE_LIMIT));
  if (cursor) url.searchParams.set('cursor', cursor);

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (response.ok) return (await response.json()) as ApiPage;

    if (RETRYABLE_STATUS.has(response.status) && attempt < MAX_RETRIES) {
      const header = Number(response.headers.get('retry-after'));
      const waitMs = (Number.isFinite(header) && header > 0 ? header : 2 ** attempt) * 1000;
      const jitterMs = Math.floor(Math.random() * 500);
      process.stdout.write(`  ${response.status}; retrying in ${waitMs + jitterMs}ms\n`);
      await sleep(waitMs + jitterMs);
      continue;
    }

    let detail = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as ApiPage;
      const code = asString(body.error?.code);
      const next = asString(body.error?.nextAction);
      if (code) detail = next ? `${code}: ${next}` : code;
    } catch {
      // A non-JSON error body adds nothing to the status code.
    }
    throw new Error(`MoveKit catalogue request failed — ${detail}`);
  }

  throw new Error('MoveKit catalogue request failed — retries exhausted');
}

/**
 * The shape written to disk: metadata only, keys in a fixed order so the
 * generated file diffs cleanly, and NO media URLs of any kind.
 *
 * `description`, `instructions` and `commonMistakes` are only ever populated
 * for exercises the account is licensed for — the API omits them from a locked
 * summary. They are kept here anyway so a later run with a real
 * `MOVEKIT_API_KEY` fills them in for everything that was bought, with no code
 * change; until then the app reads the twelve sample rows' cues out of
 * `movekit/catalog.json` (what the importer wrote) and shows DBF's own
 * coaching copy for the rest.
 */
type CatalogRow = {
  id: string;
  slug: string;
  name: string;
  aliases: string[];
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string[];
  implementsNeeded: number | null;
  movementPattern: string[];
  difficulty: string;
  durationSeconds: number | null;
  /** `licensed` when the account owns the clip, `locked` when a pack would unlock it. */
  access: 'licensed' | 'locked';
  /** Where to buy a locked exercise. Null for one the account already owns. */
  purchaseUrl: string | null;
  description: string | null;
  instructions: string[];
  commonMistakes: string[];
};

function toRow(entry: ApiExercise): CatalogRow | null {
  const slug = asString(entry.slug);
  const name = asString(entry.name);
  // A row with no slug cannot be addressed and a row with no name cannot be
  // shown, so it is dropped rather than rendered as a blank card.
  if (!slug || !name) return null;

  const access = asString(entry.access) === 'locked' ? 'locked' : 'licensed';

  return {
    id: asString(entry.id) ?? slug,
    slug,
    name,
    aliases: asStringArray(entry.aliases),
    primaryMuscles: asStringArray(entry.primaryMuscles),
    secondaryMuscles: asStringArray(entry.secondaryMuscles),
    equipment: asStringArray(entry.equipment),
    implementsNeeded: asFiniteNumber(entry.implementsNeeded),
    movementPattern: asStringArray(entry.movementPattern),
    difficulty: asString(entry.difficulty) ?? 'intermediate',
    durationSeconds: asFiniteNumber(entry.durationSeconds),
    access,
    // The exercise's own page, never a pack deep-link: prices depend on the
    // buyer's country, so the app links out and never quotes one.
    purchaseUrl: access === 'locked' ? asString(entry.purchase?.exerciseUrl) : null,
    description: asString(entry.description),
    instructions: asStringArray(entry.instructions),
    commonMistakes: asStringArray(entry.commonMistakes),
  };
}

async function main(): Promise<void> {
  process.stdout.write(`Fetching the MoveKit catalogue from ${API_URL}\n`);

  const rows = new Map<string, CatalogRow>();
  let cursor: string | null = null;
  let pages = 0;

  do {
    const page: ApiPage = await fetchPage(cursor);
    const data = Array.isArray(page.data) ? page.data : [];
    for (const entry of data) {
      const row = toRow(entry as ApiExercise);
      // Keyed by slug: the cursor is the API's, and a row arriving twice across
      // a page boundary must not become two cards.
      if (row) rows.set(row.slug, row);
    }
    cursor = asString(page.page?.nextCursor);
    pages += 1;
    process.stdout.write(`  page ${pages}: +${data.length} (${rows.size} total)\n`);
    if (pages >= MAX_PAGES) {
      throw new Error(`Stopped after ${MAX_PAGES} pages — the cursor is not terminating`);
    }
  } while (cursor);

  if (rows.size === 0) {
    throw new Error('MoveKit returned no exercises — refusing to write an empty catalogue');
  }

  const exercises = [...rows.values()].sort((a, b) => a.slug.localeCompare(b.slug));
  const licensed = exercises.filter((row) => row.access === 'licensed').length;
  const withCues = exercises.filter((row) => row.instructions.length > 0).length;

  const payload = {
    // Attribution is a CONDITION of CC BY 4.0, not a courtesy, so it travels
    // with the data rather than living only in a doc comment.
    license: {
      name: 'CC BY 4.0',
      url: 'https://creativecommons.org/licenses/by/4.0/',
      attribution: 'MoveKit, https://movekit.com',
      note: 'Exercise metadata only. No MoveKit media is included or linked: previews.movekit.com is licensed for local development, staging and evaluation only, and licensed clips arrive via movekit/import.mjs.',
    },
    source: `${API_URL}?access=${ACCESS}`,
    count: exercises.length,
    /** How many rows the running account is licensed for (12 with no key). */
    licensedCount: licensed,
    exercises,
  };

  await mkdir(path.dirname(OUT_FILE), { recursive: true });
  await writeFile(OUT_FILE, `${JSON.stringify(payload, null, 1)}\n`, 'utf8');

  const bytes = Buffer.byteLength(JSON.stringify(payload));
  process.stdout.write(
    `Wrote ${exercises.length} exercises to ${path.relative(PROJECT_ROOT, OUT_FILE)} (${(bytes / 1024).toFixed(0)} KB)\n`,
  );
  process.stdout.write(
    `  ${licensed} licensed, ${exercises.length - licensed} locked; ${withCues} carry coaching cues.\n`,
  );
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
