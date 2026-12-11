// Kept out of worker/index.ts: every export of the entry module must be a handler or a function.

/** This is a portfolio demo, so orders are deleted 30 days after they are placed (the order form says so). */
export const RETENTION_DAYS = 30;

/** Deletes orders placed more than RETENTION_DAYS before `now`; returns how many went. */
export async function purgeOldOrders(db: D1Database, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86_400_000).toISOString();
  const { meta } = await db.prepare('DELETE FROM preorders WHERE created_at < ?').bind(cutoff).run();
  return meta.changes ?? 0;
}
