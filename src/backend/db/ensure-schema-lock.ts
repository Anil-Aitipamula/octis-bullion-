import { sequelize } from "./sequelize";

type SchemaGlobal = typeof globalThis & {
  __bullionSchemaPromises?: Map<string, Promise<void>>;
  __bullionSchemaQueue?: Promise<void>;
};

const g = globalThis as SchemaGlobal;
if (!g.__bullionSchemaPromises) g.__bullionSchemaPromises = new Map();
if (!g.__bullionSchemaQueue) g.__bullionSchemaQueue = Promise.resolve();

function isDeadlockError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /deadlock found|lock wait timeout|try restarting transaction/i.test(msg);
}

function isDuplicateColumnError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /duplicate column|already exists/i.test(msg);
}

async function waitMs(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run a schema-ensure routine once across the entire Node process (surviving
 * Next.js Turbopack chunk splits & HMR), serialized through a single queue so
 * MySQL FK-linked ALTER TABLE statements never deadlock each other.
 */
export function runEnsureSchemaOnce(key: string, fn: () => Promise<void>): Promise<void> {
  const cache = g.__bullionSchemaPromises!;
  const existing = cache.get(key);
  if (existing) return existing;

  const task = (async () => {
    const prev = g.__bullionSchemaQueue!;
    let release!: () => void;
    g.__bullionSchemaQueue = new Promise<void>((r) => {
      release = r;
    });
    await prev.catch(() => undefined);
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          await fn();
          return;
        } catch (err) {
          if (isDeadlockError(err) && attempt < 3) {
            await waitMs(120 * (attempt + 1) + Math.floor(Math.random() * 80));
            continue;
          }
          throw err;
        }
      }
    } finally {
      release();
    }
  })().catch((err) => {
    cache.delete(key);
    throw err;
  });

  cache.set(key, task);
  return task;
}

/** Execute a single ALTER TABLE ADD COLUMN safely, ignoring already-present columns and retrying deadlocks. */
export async function execAddColumnSafe(sql: string): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await sequelize.query(sql);
      return;
    } catch (err) {
      if (isDuplicateColumnError(err)) return;
      if (isDeadlockError(err) && attempt < 3) {
        await waitMs(120 * (attempt + 1) + Math.floor(Math.random() * 80));
        continue;
      }
      throw err;
    }
  }
}
