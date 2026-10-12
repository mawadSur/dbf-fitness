import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { isAllowedRoute } from './routes';

/**
 * The backend half of the allowlist contract.
 *
 * Every `route` the server puts into notification_outbox.payload has to be one the client will
 * open, or the tap silently lands on home and the notification looks broken. The two sides live
 * in different languages, so nothing but this test notices when a migration (a roster nudge, an
 * admin alert, a coach reminder) starts enqueueing a route the app never listed.
 *
 * It scans the SQL migrations for `'route', '<literal>'` (optionally followed by `|| <uuid expr>`)
 * and the Edge Functions for `route: '<literal>'` / `` route: `<literal>${id}` ``, substitutes a
 * real UUID for the dynamic tail, and asserts the result is allowed.
 */

const REPO_ROOT = join(__dirname, '..', '..', '..');
const SAMPLE_UUID = '6f9619ff-8b86-4011-b42d-00c04fc964ff';

function filesUnder(dir: string, extension: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) found.push(...filesUnder(full, extension));
    else if (entry.endsWith(extension) && !entry.includes('.test.')) found.push(full);
  }
  return found;
}

type EmittedRoute = { file: string; route: string };

function sqlRoutes(): EmittedRoute[] {
  const out: EmittedRoute[] = [];
  // `'route', '/community/live/' || w.class_id::text`  or  `'route', '/(tabs)'`
  const pattern = /'route'\s*,\s*'([^']*)'(\s*\|\|)?/g;
  for (const file of filesUnder(join(REPO_ROOT, 'supabase', 'migrations'), '.sql')) {
    const sql = readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n');
    for (const match of sql.matchAll(pattern)) {
      out.push({ file, route: match[2] ? `${match[1]}${SAMPLE_UUID}` : match[1] });
    }
  }
  return out;
}

function functionRoutes(): EmittedRoute[] {
  const out: EmittedRoute[] = [];
  const pattern = /\broute\s*:\s*(['`])([^'`$]*)(\$\{[^}]+\})?\1/g;
  for (const file of filesUnder(join(REPO_ROOT, 'supabase', 'functions'), '.ts')) {
    for (const match of readFileSync(file, 'utf8').matchAll(pattern)) {
      out.push({ file, route: match[3] ? `${match[2]}${SAMPLE_UUID}` : match[2] });
    }
  }
  return out;
}

describe('notification routes emitted by the backend', () => {
  const emitted = [...sqlRoutes(), ...functionRoutes()];

  it('finds the routes the outbox is known to enqueue (the scan itself works)', () => {
    const routes = emitted.map((e) => e.route);
    // send_nudge() and enqueue_live_class_reminders() in 20260921141000_notification_outbox.sql.
    expect(routes).toContain('/(tabs)');
    expect(routes).toContain(`/community/live/${SAMPLE_UUID}`);
  });

  it('every emitted route is one the tap handler will open', () => {
    const rejected = emitted.filter((e) => !isAllowedRoute(e.route));
    expect(rejected).toEqual([]);
  });
});
