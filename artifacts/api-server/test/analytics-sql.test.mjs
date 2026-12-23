import test from "node:test";
import assert from "node:assert/strict";

let pool;
try {
  pool = (await import("@workspace/db")).pool;
} catch {
  pool = null;
}

const hasDb = pool != null;

test("analytics/users SQL: users and markers counts are queryable", (t) => {
  if (!hasDb) { t.skip(); return; }
  const start = Date.now();
  return Promise.all([
    pool.query("SELECT count(*)::int AS c FROM users"),
    pool.query("SELECT count(*)::int AS c FROM markers"),
  ]).then(([users, markers]) => {
    assert.ok(Number.isInteger(users.rows[0].c), "users count should be an integer");
    assert.ok(Number.isInteger(markers.rows[0].c), "markers count should be an integer");
  });
});

test("analytics/activity SQL: audit_logs queryable in time range", (t) => {
  if (!hasDb) { t.skip(); return; }
  const from = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = new Date();
  return pool.query(
    "SELECT count(*)::int AS total FROM audit_logs WHERE created_at >= $1 AND created_at < $2",
    [from, to]
  ).then((result) => {
    assert.ok(Number.isInteger(result.rows[0].total), "audit_logs total should be an integer");
  });
});

test("analytics/payment_counts SQL: CASE WHEN currency filter works", (t) => {
  if (!hasDb) { t.skip(); return; }
  const from = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = new Date();
  return pool.query(`
    SELECT creator_user_id,
      sum(CASE WHEN currency='pln' THEN currency_total ELSE 0 END)::bigint AS payments_pln
    FROM (
      SELECT creator_user_id, currency, sum(amount_cents) FILTER (WHERE status='paid')::bigint AS currency_total
      FROM stripe_pin_purchases WHERE created_at >= $1 AND created_at < $2 GROUP BY creator_user_id, currency
    ) p GROUP BY creator_user_id
  `, [from, to]).then((result) => {
    assert.ok(Array.isArray(result.rows), "payment_counts should return rows");
    for (const row of result.rows) {
      assert.ok(Number.isInteger(row.payments_pln), "payments_pln should be an integer");
    }
  });
});

test("analytics/activity SQL: status filter on details->>'status'", (t) => {
  if (!hasDb) { t.skip(); return; }
  const from = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = new Date();
  return pool.query(
    `SELECT count(*)::int AS total FROM audit_logs
     WHERE created_at >= $1 AND created_at < $2 AND details->>'status' = $3`,
    [from, to, "paid"]
  ).then((result) => {
    assert.ok(Number.isInteger(result.rows[0].total), "status-filtered audit_logs total should be an integer");
  });
});
