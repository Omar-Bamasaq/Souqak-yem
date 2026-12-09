import assert from "node:assert/strict";
import test from "node:test";
import { startStudioServer } from "../testSupport/studioServer.js";

const mongo = process.env.SOUQAK_DESIGN_LOCAL_MONGOD;

test("the existing add-product API creates products only in the selected workspace", { skip: !mongo }, async t => {
  const app = await startStudioServer(mongo, { storefront: true, owner: true });
  t.after(() => app.close());
  const headers = { authorization: `Bearer ${app.users.seller.token}`, "content-type": "application/json",
    cookie: "csrfToken=owner-test", "x-csrf-token": "owner-test" };
  const title = "سلة جديدة لاختبار الأسر";
  const response = await fetch(app.origin + "/api/ads", { method: "POST", headers,
    body: JSON.stringify({ title, storeProduct: true, storeType: "family-production", categoryId: String(app.ids.category),
      price: 2500, currency: "YER_SANAA", inventoryEnabled: true, stockQuantity: 4, isAvailable: true }) });
  const product = await response.json();
  assert.equal(response.status, 201, JSON.stringify(product));
  const ownerList = async type => {
    const url = new URL("/api/stores/owner/products", app.origin);
    url.search = new URLSearchParams({ storeType: type, q: title });
    const result = await fetch(url, { headers });
    assert.equal(result.status, 200);
    return result.json();
  };
  assert.equal((await ownerList("family-production")).products[0].title, title);
  assert.equal((await ownerList("store")).total, 0);
  const marketplace = await fetch(app.origin + "/api/ads/my", { headers });
  assert.ok((await marketplace.json()).every(ad => ad.title !== title));
});
