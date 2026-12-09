import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const frontendRoot = fs.existsSync(path.join(process.cwd(), "src"))
  ? process.cwd()
  : path.join(process.cwd(), "frontend");
const source = fs.readFileSync(path.join(frontendRoot, "src", "pages", "Storefront.jsx"), "utf8");

test("store cart opens from the shared header and displays the server item count", () => {
  const surface = fs.readFileSync(path.join(frontendRoot, "src", "components", "StoreSurface.jsx"), "utf8");
  assert.match(source, /navigate\("\/cart", \{ state: \{ storeSlug: store\.slug \} \}\)/);
  assert.match(source, /response\.data\?\.itemCount/);
  assert.match(surface, /cartCount > 0/);
  assert.match(surface, /aria-label=\{`فتح سلة المتجر/);
  assert.match(surface, /className="shop-icon-button shop-bag"/);
});

test("store cart continues shopping at the active store product section", () => {
  const cart = fs.readFileSync(
    path.join(frontendRoot, "src", "pages", "StoreCart.jsx"),
    "utf8"
  );
  assert.match(cart, /const continueShoppingPath = location\.state\?\.storeSlug[\s\S]*?#products/);
  assert.ok(cart.indexOf("location.state?.storeSlug") < cart.indexOf("cart.store?.slug"));
  assert.match(cart, /location\.state\?\.storeSlug/);
  assert.match(cart, /<Link to=\{continueShoppingPath\}[\s\S]*?>متابعة التسوق<\/Link>/);
  assert.doesNotMatch(cart, /<Link to="\/"[^>]*>متابعة التسوق<\/Link>/);
});

test("store checkout shows bank details and converts a proof image to WebP before submission", () => {
  const cart = fs.readFileSync(
    path.join(frontendRoot, "src", "pages", "StoreCart.jsx"),
    "utf8"
  );
  const compression = fs.readFileSync(
    path.join(frontendRoot, "src", "lib", "imageCompression.js"),
    "utf8"
  );

  assert.match(cart, /بيانات التحويل البنكي/);
  assert.match(cart, /bankAccountId/);
  assert.match(cart, /paymentReceipt/);
  assert.match(cart, /prepareReceiptImage\(file\)/);
  assert.match(cart, /ارفع صورة سند التحويل قبل إرسال الطلب/);
  assert.match(compression, /fileType: "image\/webp"/);
  assert.match(compression, /converted\.type !== "image\/webp"/);
});

test("store owners can inspect payment proof through the protected-file route", () => {
  const orders = fs.readFileSync(path.join(frontendRoot, "src", "pages", "StoreOrders.jsx"), "utf8");

  assert.match(orders, /data\?\.storePaymentDetails/);
  assert.match(orders, /عرض سند التحويل/);
  assert.match(orders, /useProtectedFiles\(api,\s*\[previewDoc\]\)/);
  assert.match(orders, /normalizeProtectedFilePath\(previewDoc\)/);
  assert.match(orders, /setPreviewDoc\(payment\.receiptImage\)/);
  assert.doesNotMatch(orders, /uploadsUrl\(data\?\.storePaymentDetails\.receiptImage\)/);
  assert.match(orders, /<DocumentPreviewModal/);
  assert.doesNotMatch(orders, /target="_blank"[\s\S]{0,150}data\?\.storePaymentDetails\.receiptImage/);
});
