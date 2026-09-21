/**
 * Minimal chainable Supabase stand-in for screen tests. Register a handler per table with
 * `setTable`; it receives what the screen asked for (method, filters, payload) and returns
 * `{ data, error }`. Not used by app code.
 */
export type FakeOps = {
  table: string;
  /** Set when the screen used `.single()` (0 rows => PGRST116) rather than `.maybeSingle()`. */
  single?: boolean;
  method: 'select' | 'insert' | 'update' | 'delete' | 'upsert';
  filters: [string, unknown][];
  payload?: unknown;
};
export type FakeResult = { data: unknown; error: Error | null };
type Handler = (ops: FakeOps) => FakeResult | Promise<FakeResult>;

const handlers = new Map<string, Handler>();
export const fakeCalls: FakeOps[] = [];
let session: { user: { id: string } } | null = { user: { id: 'user-1' } };

export function resetFake() {
  handlers.clear();
  fakeCalls.length = 0;
  session = { user: { id: 'user-1' } };
}
export function setTable(table: string, handler: Handler) {
  handlers.set(table, handler);
}
export function setSession(next: { user: { id: string } } | null) {
  session = next;
}

function makeBuilder(table: string) {
  const ops: FakeOps = { table, method: 'select', filters: [] };
  const builder: Record<string, unknown> = {};
  const chain = () => builder;
  // `gte`/`lt` are range filters (the workout-day screen bounds completed_at to the
  // current UTC day); they chain like `select` and are not recorded as `filters`.
  for (const name of ['select', 'order', 'limit', 'in', 'gte', 'lt']) builder[name] = chain;
  builder.eq = (column: string, value: unknown) => {
    ops.filters.push([column, value]);
    return builder;
  };
  for (const name of ['insert', 'update', 'upsert'] as const) {
    builder[name] = (payload: unknown) => {
      ops.method = name;
      ops.payload = payload;
      return builder;
    };
  }
  builder.delete = () => {
    ops.method = 'delete';
    return builder;
  };
  builder.single = () => {
    ops.single = true;
    return builder;
  };
  builder.maybeSingle = chain;
  builder.then = (resolve: (v: FakeResult) => unknown, reject: (e: unknown) => unknown) => {
    fakeCalls.push({ ...ops, filters: [...ops.filters] });
    const handler = handlers.get(table);
    const result = handler ? handler(ops) : { data: null, error: null };
    return Promise.resolve(result)
      .then((r) =>
        ops.single && r.data == null && !r.error
          ? { data: null, error: Object.assign(new Error('0 rows'), { code: 'PGRST116' }) }
          : r
      )
      .then(resolve, reject);
  };
  return builder;
}

/**
 * Records every `rpc()` the code under test fires, so a suite can assert on it.
 * Reset with `fakeRpcCalls.length = 0` alongside `fakeCalls`.
 */
export const fakeRpcCalls: { fn: string; args: unknown }[] = [];

export const fakeSupabase = {
  from: (table: string) => makeBuilder(table),
  /**
   * Sign-up calls `accept_terms` (Apple guideline 1.2) right after creating the account.
   * Without this member the stub threw `_client.supabase.rpc is not a function`, which
   * sign-up swallows as a non-fatal warning — so the suites still passed while the
   * acceptance write was silently never exercised. Resolving `{ error: null }` keeps the
   * happy path honest; a suite that cares can push a failure through `fakeRpcCalls`.
   */
  rpc: (fn: string, args?: unknown) => {
    fakeRpcCalls.push({ fn, args });
    return Promise.resolve({ data: null, error: null });
  },
  auth: {
    getSession: () => Promise.resolve({ data: { session } }),
    onAuthStateChange: () => ({
      data: { subscription: { unsubscribe: () => undefined } },
    }),
    signInWithPassword: jest.fn(),
    signUp: jest.fn(),
  },
};
