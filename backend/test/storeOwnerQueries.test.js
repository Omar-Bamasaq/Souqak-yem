import assert from "node:assert/strict";
import test from "node:test";
import { ownerListQuery, ownerProductFilter } from "../src/utils/storeOwnerQueries.js";

test("owner lists bound pagination and interpret search input literally", () => {
  const query = ownerListQuery({ page: "99999", limit: "999", q: "  [سلة]+  " });
  assert.equal(query.page, 10000);
  assert.equal(query.limit, 30);
  assert.equal(query.skip, 299970);
  assert.equal(query.search.test("طلب [سلة]+"), true);
  assert.equal(query.search.test("طلب سلة"), false);
  assert.equal(ownerListQuery({ page: "bad", limit: ["1", "5"] }).page, 1);
});

test("inventory-aware filters avoid advertising zero stock as available", () => {
  assert.deepEqual(ownerProductFilter("available", true).$nor, [{ inventoryEnabled: true, stockQuantity: 0 }]);
  assert.ok(!ownerProductFilter("available", false).$nor);
  assert.deepEqual(ownerProductFilter("low", true).stockQuantity, { $gte: 0, $lte: 5 });
  assert.equal(ownerProductFilter("archived").$or[1].status, "archived");
});

test("owner availability and inventory alerts follow the storefront expiration boundary", () => {
  const now = new Date("2026-12-09T09:00:00Z");
  assert.deepEqual(ownerProductFilter("available", true, now).expiresAt, { $gt: now });
  assert.deepEqual(ownerProductFilter("low", true, now).expiresAt, { $gt: now });
  assert.deepEqual(ownerProductFilter("expired", true, now).$or[1], { status: "approved", expiresAt: { $lte: now } });
});
