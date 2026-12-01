import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import storesRouter from "../src/routes/stores.js";
import StoreProfile from "../src/models/StoreProfile.js";
import Plan from "../src/models/Plan.js";
import PurchaseRequest from "../src/models/PurchaseRequest.js";
import Category from "../src/models/Category.js";
import City from "../src/models/City.js";
import User from "../src/models/User.js";
import AdminNotification from "../src/models/AdminNotification.js";
import {
  normalizeStoreSlug,
  validateSelectedCategories,
  validateStoreSubmission,
  validateStoreEmail,
  validateCoordinates,
  getStorePlanSnapshot,
  validateStoreSlug,
  STORE_FIELD_LIMITS,
  validateStoreDescription
} from "../src/utils/storeValidation.js";

function query(value) {
  return {
    select() { return this; },
    populate() { return this; },
    sort() { return this; },
    lean() { return Promise.resolve(value); }
  };
}

async function invokeStoreCreate(maxCategories, selectedCategories, coordinates = {}, notificationEmail = "owner@example.com", options = {}) {
  const storeType = options.storeType || "store";
  const activityKey = options.activityKey || (storeType === "family-production" ? "family-food" : "cars");
  const categorySlugs = storeType === "family-production"
    ? ["dry-foods", "dairy-products", "other-food"]
    : ["cars-for-sale", "cars-for-rent", "cars-transfer"];
  const effects = { storeCreates: 0, purchaseRequestCreates: 0 };
  const originals = {
    storeFindOne: StoreProfile.findOne,
    storeExists: StoreProfile.exists,
    storeCreate: StoreProfile.create,
    planFindById: Plan.findById,
    requestFindOne: PurchaseRequest.findOne,
    requestCreate: PurchaseRequest.create,
    categoryFind: Category.find,
    cityFind: City.find,
    userFindById: User.findById,
    userFind: User.find,
    adminNotificationCreate: AdminNotification.create
  };
  StoreProfile.findOne = () => query(null);
  StoreProfile.exists = async () => null;
  StoreProfile.create = async (data) => {
    effects.storeCreates += 1;
    if (options.storeCreateError) throw options.storeCreateError;
    return { _id: "store-id", ...data };
  };
  Plan.findById = () => query({ _id: "plan-id", type: storeType, isActive: true, limits: { maxCategories }, price: 0, currency: "YER_ADEN", durationInDays: 30 });
  PurchaseRequest.findOne = () => query(null);
  PurchaseRequest.create = async (data) => { effects.purchaseRequestCreates += 1; return data; };
  Category.find = (filter) => query(filter._id.$in.map((_id, index) => ({
    _id,
    slug: categorySlugs[index]
  })));
  City.find = () => query([]);
  User.findById = () => ({ select() { return this; }, lean: async () => null });
  User.find = () => ({ select: async () => [] });
  AdminNotification.create = async (data) => data;

  try {
    const route = storesRouter.stack.find((layer) => layer.route?.path === "/" && layer.route.methods.post);
    const handler = route.route.stack.at(-1).handle;
    const result = { statusCode: 201, body: null };
    const res = { status(code) { result.statusCode = code; return this; }, json(body) { result.body = body; return this; } };
    await handler({
      user: { id: "owner-id" },
      body: {
        storeType,
        storeName: "متجر تجريبي",
        slug: "matjar-tajrebi",
        activityKey,
        planId: "plan-id",
        email: "",
        notificationEmail,
        description: options.description || "",
        ...(storeType === "family-production" ? {
          phones: JSON.stringify(options.phones || [{ type: "mobile", value: "771234567" }]),
          whatsapp: JSON.stringify(options.whatsapp || [{ type: "whatsapp", value: "771234568" }])
        } : {}),
        ...(options.phones !== undefined ? { phones: JSON.stringify(options.phones) } : {}),
        ...(options.whatsapp !== undefined ? { whatsapp: JSON.stringify(options.whatsapp) } : {}),
        selectedCategories: JSON.stringify(selectedCategories),
        customCityName: "صنعاء",
        ...coordinates
      },
      files: [],
      app: null
    }, res);
    return { ...result, effects };
  } finally {
    StoreProfile.findOne = originals.storeFindOne;
    StoreProfile.exists = originals.storeExists;
    StoreProfile.create = originals.storeCreate;
    Plan.findById = originals.planFindById;
    PurchaseRequest.findOne = originals.requestFindOne;
    PurchaseRequest.create = originals.requestCreate;
    Category.find = originals.categoryFind;
    City.find = originals.cityFind;
    User.findById = originals.userFindById;
    User.find = originals.userFind;
    AdminNotification.create = originals.adminNotificationCreate;
  }
}

test("normalizeStoreSlug lowers and strips unsafe characters", () => {
  assert.equal(normalizeStoreSlug("  My Store 123! "), "my-store-123");
  assert.equal(normalizeStoreSlug("سوقك متجر"), "سوقك-متجر");
});

test("store slugs allow only unique-safe lowercase English words and hyphens", () => {
  assert.deepEqual(validateStoreSlug("matjar-albamasaq"), { valid: true, slug: "matjar-albamasaq" });
  for (const slug of ["ab", "-matjar", "matjar-", "matjar--store", "https://example.com", "store.name", "admin"]) {
    assert.equal(validateStoreSlug(slug).valid, false, slug);
  }
});

test("selected categories rejects duplicates, empty input, and over-limit values", () => {
  const empty = validateSelectedCategories([], 5);
  assert.equal(empty.valid, false);
  assert.match(empty.message, /at least one|empty/i);

  const unlimited = validateSelectedCategories(["a", "b", "c"], 0);
  assert.equal(unlimited.valid, true);

  const valid = validateSelectedCategories(["64d3d93a1a2b3c4d5e6f7788", "64d3d93a1a2b3c4d5e6f7789"], 2);
  assert.equal(valid.valid, true);

  const dup = validateSelectedCategories(["a", "a"], 2);
  assert.equal(dup.valid, false);
  assert.match(dup.message, /duplicate/i);

  const over = validateSelectedCategories(["a", "b", "c"], 2);
  assert.equal(over.valid, false);
  assert.match(over.message, /maximum/i);
});

test("store map coordinates are optional but must be a valid pair within geographic bounds", () => {
  assert.deepEqual(validateCoordinates("", ""), { valid: true, lat: null, lng: null });
  assert.deepEqual(validateCoordinates("15.3694", "44.1910"), {
    valid: true,
    lat: 15.3694,
    lng: 44.191
  });
  assert.equal(validateCoordinates("15", "").valid, false);
  assert.equal(validateCoordinates("91", "44").valid, false);
  assert.equal(validateCoordinates("15", "-181").valid, false);
});

test("store creation accepts unlimited categories at zero and enforces positive plan limits", async () => {
  const categories = ["64d3d93a1a2b3c4d5e6f7788", "64d3d93a1a2b3c4d5e6f7789", "64d3d93a1a2b3c4d5e6f7790"];
  const unlimited = await invokeStoreCreate(0, categories);
  const capped = await invokeStoreCreate(2, categories);

  assert.equal(unlimited.statusCode, 201);
  assert.equal(unlimited.body.store.notificationEmail, "owner@example.com");
  assert.equal(unlimited.body.store.slug, "matjar-tajrebi");
  assert.equal(capped.statusCode, 400);
  assert.match(capped.body.message || capped.body.error, /Maximum allowed categories/i);

  const invalidCoordinates = await invokeStoreCreate(0, categories, { lat: "91", lng: "44" });
  assert.equal(invalidCoordinates.statusCode, 400);
  assert.match(invalidCoordinates.body.error, /Latitude/);
});

test("store creation requires a valid private notification email", async () => {
  const categories = ["64d3d93a1a2b3c4d5e6f7788"];
  const missing = await invokeStoreCreate(0, categories, {}, "");
  const invalid = await invokeStoreCreate(0, categories, {}, "not-an-email");

  assert.equal(missing.statusCode, 400);
  assert.equal(invalid.statusCode, 400);
  assert.match(missing.body.error, /بريد/);
  assert.match(invalid.body.error, /البريد الإلكتروني/);
  assert.deepEqual(validateStoreEmail(""), { valid: true, email: "" });
  assert.equal(validateStoreEmail("owner@example.com", { required: true }).valid, true);
  assert.equal(StoreProfile.schema.path("notificationEmail").options.select, false);
});

test("store submission validation requires required fields and valid plan constraints", () => {
  const result = validateStoreSubmission({
    storeName: "",
    businessActivity: "",
    selectedCategories: ["a", "b", "c"],
    plan: { type: "store", maxCategories: 2 }
  });

  test("store descriptions use Mongoose UTF-16 length limits without changing text", () => {
    assert.equal(STORE_FIELD_LIMITS.description, 1000);
    const text999 = `${"ا".repeat(997)}😀`;
    const text1000 = `${"ا".repeat(998)}😀`;
    const text1001 = `${"ا".repeat(999)}😀`;
    assert.equal(text999.length, 999);
    assert.equal(validateStoreDescription(text999).valid, true);
    assert.equal(validateStoreDescription(text1000).valid, true);
    assert.deepEqual(validateStoreDescription(text1000).description, text1000);
    assert.equal(validateStoreDescription(text1001).valid, false);
    assert.match(validateStoreDescription(text1001).message, /الوصف.*1000/);
    assert.equal(validateStoreDescription("سطر أول\n\nسطر ثانٍ").description, "سطر أول\n\nسطر ثانٍ");
    assert.equal(StoreProfile.schema.path("description").options.maxlength, STORE_FIELD_LIMITS.description);
    assert.equal(StoreProfile.schema.path("slug").options.maxlength, STORE_FIELD_LIMITS.storeSlug);
    assert.equal(StoreProfile.schema.path("location").options.maxlength, STORE_FIELD_LIMITS.location);
    assert.equal(StoreProfile.schema.path("customCityName").options.maxlength, STORE_FIELD_LIMITS.customCityName);
    assert.equal(StoreProfile.schema.path("phones").schema.path("value").options.maxlength, STORE_FIELD_LIMITS.phone);
    assert.equal(StoreProfile.schema.path("whatsapp").schema.path("value").options.maxlength, STORE_FIELD_LIMITS.phone);
  });

  test("creation accepts valid descriptions for stores and family production and rejects a direct over-limit API request before writes", async () => {
    const categories = ["64d3d93a1a2b3c4d5e6f7788"];
    const validStore999 = await invokeStoreCreate(0, categories, {}, "owner@example.com", {
      description: "x".repeat(999)
    });
    const validStore1000 = await invokeStoreCreate(0, categories, {}, "owner@example.com", {
      description: "x".repeat(1000)
    });
    const validFamily = await invokeStoreCreate(0, categories, {}, "owner@example.com", {
      storeType: "family-production",
      description: "وصف أسرة منتجة صحيح"
    });
    const invalid = await invokeStoreCreate(0, categories, {}, "owner@example.com", {
      description: "x".repeat(1001)
    });
    const invalidFamily = await invokeStoreCreate(0, categories, {}, "owner@example.com", {
      storeType: "family-production",
      description: "x".repeat(1001)
    });
    const invalidContact = await invokeStoreCreate(0, categories, {}, "owner@example.com", {
      phones: [{ type: "mobile", value: "1".repeat(31) }]
    });

    assert.equal(validStore999.statusCode, 201);
    assert.equal(validStore1000.statusCode, 201);
    assert.equal(validFamily.statusCode, 201);
    assert.equal(invalid.statusCode, 400);
    assert.match(invalid.body.error, /الوصف.*1000/);
    assert.deepEqual(invalid.effects, { storeCreates: 0, purchaseRequestCreates: 0 });
    assert.equal(invalidFamily.statusCode, 400);
    assert.deepEqual(invalidFamily.effects, { storeCreates: 0, purchaseRequestCreates: 0 });
    assert.equal(invalidContact.statusCode, 400);
    assert.match(invalidContact.body.error, /رقم الهاتف.*30/);
    assert.deepEqual(invalidContact.effects, { storeCreates: 0, purchaseRequestCreates: 0 });
  });

  test("Mongoose validation errors return safe Arabic field errors instead of HTTP 500", async () => {
    const invalidDocument = new StoreProfile({
      userId: new mongoose.Types.ObjectId(),
      storeName: "متجر تجريبي",
      slug: "matjar-tajrebi",
      businessActivity: "معرض سيارات",
      description: "x".repeat(1001)
    });
    let validationError;
    await assert.rejects(invalidDocument.validate(), (error) => {
      validationError = error;
      return error instanceof mongoose.Error.ValidationError;
    });

    const response = await invokeStoreCreate(0, ["64d3d93a1a2b3c4d5e6f7788"], {}, "owner@example.com", {
      description: "وصف صحيح",
      storeCreateError: validationError
    });
    assert.equal(response.statusCode, 400);
    assert.match(response.body.fields.description, /الوصف/);
    assert.match(response.body.fields.description, /1000/);
    assert.equal(JSON.stringify(response.body).includes("x".repeat(1001)), false);
    assert.equal(JSON.stringify(response.body).includes("stack"), false);

    const invalidContactDocument = new StoreProfile({
      userId: new mongoose.Types.ObjectId(),
      storeName: "متجر تجريبي",
      slug: "matjar-tajrebi",
      businessActivity: "معرض سيارات",
      phones: [{ type: "mobile", value: "1".repeat(31) }]
    });
    let contactValidationError;
    await assert.rejects(invalidContactDocument.validate(), (error) => {
      contactValidationError = error;
      return error instanceof mongoose.Error.ValidationError;
    });
    const contactResponse = await invokeStoreCreate(0, ["64d3d93a1a2b3c4d5e6f7788"], {}, "owner@example.com", {
      storeCreateError: contactValidationError
    });
    assert.match(contactResponse.body.fields["phones.0.value"], /رقم الهاتف.*30/);
  });

  test("editing rejects an over-limit description before saving and preserves the existing profile", async () => {
    const originals = {
      findOne: StoreProfile.findOne,
      findByIdAndUpdate: StoreProfile.findByIdAndUpdate
    };
    const existingStore = {
      _id: "store-id",
      userId: "owner-id",
      storeType: "store",
      description: "وصف محفوظ دون تغيير"
    };
    let updateCalls = 0;
    StoreProfile.findOne = () => query(existingStore);
    StoreProfile.findByIdAndUpdate = async () => {
      updateCalls += 1;
      return existingStore;
    };

    try {
      const route = storesRouter.stack.find((layer) => layer.route?.path === "/me" && layer.route.methods.patch);
      const handler = route.route.stack.at(-1).handle;
      for (const storeType of ["store", "family-production"]) {
        existingStore.storeType = storeType;
        const result = { statusCode: 200, body: null };
        const res = {
          status(code) { result.statusCode = code; return this; },
          json(body) { result.body = body; return this; }
        };
        await handler({
          user: { id: "owner-id" },
          query: { storeType },
          body: { description: "x".repeat(1001) },
          files: {}
        }, res);

        assert.equal(result.statusCode, 400);
        assert.match(result.body.error, /الوصف.*1000/);
        assert.equal(updateCalls, 0);
        assert.equal(existingStore.description, "وصف محفوظ دون تغيير");
      }

      const contactResult = { statusCode: 200, body: null };
      const contactResponse = {
        status(code) { contactResult.statusCode = code; return this; },
        json(body) { contactResult.body = body; return this; }
      };
      await handler({
        user: { id: "owner-id" },
        query: { storeType: "store" },
        body: { phones: [{ type: "mobile", value: "1".repeat(31) }] },
        files: {}
      }, contactResponse);
      assert.equal(contactResult.statusCode, 400);
      assert.match(contactResult.body.error, /رقم الهاتف.*30/);
      assert.equal(updateCalls, 0);
    } finally {
      StoreProfile.findOne = originals.findOne;
      StoreProfile.findByIdAndUpdate = originals.findByIdAndUpdate;
    }
  });

  assert.equal(result.valid, false);
  assert.match(result.message, /storeName|businessActivity|maximum/i);
});

test("plan snapshot keeps the server-side price and duration for store approval", () => {
  const snapshot = getStorePlanSnapshot({
    price: 5000,
    currency: "YER_ADEN",
    durationInDays: 30,
    isActive: true
  });

  assert.deepEqual(snapshot, {
    price: 5000,
    currency: "YER_ADEN",
    duration: 30
  });
});

test("store request snapshot includes duration independently of later plan changes", () => {
  const snapshot = getStorePlanSnapshot({
    price: 7000,
    currency: "USD",
    durationInDays: 90
  });

  assert.equal(snapshot.price, 7000);
  assert.equal(snapshot.currency, "USD");
  assert.equal(snapshot.duration, 90);
});
