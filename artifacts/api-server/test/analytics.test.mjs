import test from "node:test";
import assert from "node:assert/strict";
import { analyticsAccessStatus, csvCell, percentChange } from "../src/lib/analytics-core.mjs";

test("analytics authorization is limited to the master admin and the designated moderator", () => {
  assert.equal(analyticsAccessStatus(null), 401);
  assert.equal(analyticsAccessStatus({ id: 45, role: "master_admin", slug: "don_hudinni" }), 200);
  assert.equal(analyticsAccessStatus({ id: 82, role: "moderator", slug: "don_lisciasty" }), 200);
  for (const user of [
    { id: 2, role: "moderator", slug: "inny-moderator" },
    { id: 2, role: "moderator" },
    { id: 1, role: "admin", slug: "inny-kreator" },
    { id: 18, role: "admin", slug: "don_lisciasty" },
    { id: 19, role: "user", slug: "odbiorca" },
  ]) assert.equal(analyticsAccessStatus(user), 403);
});

test("period comparison handles zero baselines and rounds to one decimal", () => {
  assert.equal(percentChange(0, 0), 0);
  assert.equal(percentChange(1, 0), null);
  assert.equal(percentChange(10, 8), 25);
  assert.equal(percentChange(2, 3), -33.3);
});

test("CSV escapes formulas and quotes", () => {
  assert.equal(csvCell("=1+1"), `"'=1+1"`);
  assert.equal(csvCell(`Jan "Kowalski"`), `"Jan ""Kowalski"""`);
  assert.equal(csvCell(null), `""`);
});
