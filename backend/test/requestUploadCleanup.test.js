import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import sharp from "sharp";
import Category from "../src/models/Category.js";
import City from "../src/models/City.js";
import DraftAction from "../src/models/DraftAction.js";
import Plan from "../src/models/Plan.js";
import PurchaseRequest from "../src/models/PurchaseRequest.js";
import StoreProfile from "../src/models/StoreProfile.js";
import StoreSubscription from "../src/models/StoreSubscription.js";
import storesRouter from "../src/routes/stores.js";
import { registerRequestUploadCleanup } from "../src/utils/requestUploadCleanup.js";

function query(value) {
  return {
    select() { return this; },
    populate() { return this; },
    sort() { return this; },
    lean() { return Promise.resolve(value); }
  };
}

async function invokeDraftStoreRequest({ sourceFile, existingStore, existingPending, purchaseRequestError }) {
  const originals = {
    storeFindOne: StoreProfile.findOne,
    storeExists: StoreProfile.exists,
    storeUpdate: StoreProfile.findByIdAndUpdate,
    storeDelete: StoreProfile.findByIdAndDelete,
    planFindById: Plan.findById,
    categoryFind: Category.find,
    cityFind: City.find,
    requestFindOne: PurchaseRequest.findOne,
    requestCreate: PurchaseRequest.create,
    draftFindOne: DraftAction.findOne,
    draftUpdate: DraftAction.updateOne,
    consoleError: console.error
  };
  const response = new EventEmitter();
  const result = { statusCode: 200, body: null };
  response.status = function status(code) { result.statusCode = code; return this; };
  response.json = function json(body) { result.body = body; return this; };
  const cleanup = registerRequestUploadCleanup({ files: [{ path: sourceFile }] }, response);
  const counters = { storeDeletes: 0, purchaseRequestCreates: 0, draftUpdates: 0 };

  StoreProfile.findOne = () => query(existingStore);
  StoreProfile.exists = async () => null;
  StoreProfile.findByIdAndUpdate = (_id, update) => {
    existingStore.update = update;
    return query({ ...existingStore, ...update });
  };
  StoreProfile.findByIdAndDelete = async () => { counters.storeDeletes += 1; };
  Plan.findById = () => query({
    _id: "plan-id",
    type: "store",
    isActive: true,
    limits: { maxCategories: 0 },
    price: 100,
    currency: "YER_ADEN",
    durationInDays: 30
  });
  Category.find = (filter) => query(filter._id.$in.map((_id) => ({
    _id,
    slug: "cars-for-sale"
  })));
  City.find = () => query([]);
  PurchaseRequest.findOne = (filter) => query(filter.storeProfile ? existingPending : null);
  PurchaseRequest.create = async () => {
    counters.purchaseRequestCreates += 1;
    if (purchaseRequestError) throw purchaseRequestError;
    throw new Error("Unexpected purchase-request creation");
  };
  DraftAction.findOne = () => query({
    _id: "draft-id",
    userId: "owner-id",
    type: "store_creation",
    status: "incomplete",
    planId: "plan-id",
    expiresAt: new Date(Date.now() + 60_000)
  });
  DraftAction.updateOne = async () => { counters.draftUpdates += 1; };
  console.error = () => {};

  try {
    const route = storesRouter.stack.find((layer) => layer.route?.path === "/" && layer.route.methods.post);
    const handler = route.route.stack.at(-1).handle;
    await handler({
      user: { id: "owner-id", name: "متجر تجريبي" },
      body: {
        draftActionId: "draft-id",
        storeType: "store",
        storeName: existingStore.storeName,
        slug: existingStore.slug,
        activityKey: "cars",
        planId: "plan-id",
        description: "وصف صالح",
        selectedCategories: JSON.stringify(["64d3d93a1a2b3c4d5e6f7788"]),
        customCityName: "صنعاء",
        phone: "771234567",
        notificationEmail: "owner@example.com"
      },
      files: [{ path: sourceFile }],
      storeRequestUploadCleanup: cleanup
    }, response);
  } finally {
    StoreProfile.findOne = originals.storeFindOne;
    StoreProfile.exists = originals.storeExists;
    StoreProfile.findByIdAndUpdate = originals.storeUpdate;
    StoreProfile.findByIdAndDelete = originals.storeDelete;
    Plan.findById = originals.planFindById;
    Category.find = originals.categoryFind;
    City.find = originals.cityFind;
    PurchaseRequest.findOne = originals.requestFindOne;
    PurchaseRequest.create = originals.requestCreate;
    DraftAction.findOne = originals.draftFindOne;
    DraftAction.updateOne = originals.draftUpdate;
    console.error = originals.consoleError;
  }

  return { response, result, cleanup, counters };
}

test("failed requests remove only upload files created for that request", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "souqak-upload-cleanup-test-"));
  let outsideDirectory;
  try {
    const requestFile = path.join(directory, "request-image.webp");
    const requestThumb = path.join(directory, "request-image.thumb.webp");
    const unrelatedStoreFile = path.join(directory, "other-store-image.webp");
    await Promise.all([requestFile, requestThumb, unrelatedStoreFile].map((file) => fs.writeFile(file, "image")));

    const req = {
      files: [{
        path: requestFile,
        imageVariants: {
          full: "request-image.webp",
          med: "request-image.med.webp",
          thumb: "request-image.thumb.webp"
        }
      }]
    };
    outsideDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "souqak-upload-outside-test-"));
    const outsideFile = path.join(outsideDirectory, "outside.webp");
    await fs.writeFile(outsideFile, "other store");
    const res = new EventEmitter();
    const cleanup = registerRequestUploadCleanup(req, res);
    assert.equal(cleanup.addDerivedPath(path.join(directory, "other-store-image.webp"), requestFile), false);
    assert.equal(cleanup.addDerivedPath(outsideFile, requestFile), false);
    assert.equal(
      cleanup.addDerivedPath(path.join(directory, "..", path.basename(outsideDirectory), "outside.webp"), requestFile),
      false
    );
    res.emit("finish");
    await cleanup.waitForCleanup();

    await assert.rejects(fs.access(requestFile), { code: "ENOENT" });
    await assert.rejects(fs.access(requestThumb), { code: "ENOENT" });
    await assert.doesNotReject(fs.access(unrelatedStoreFile));
    await assert.doesNotReject(fs.access(outsideFile));
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
    if (outsideDirectory) await fs.rm(outsideDirectory, { recursive: true, force: true });
  }
});

test("store validation rejections clean new uploads without writing store data", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "souqak-store-validation-cleanup-test-"));
  const sourceFile = path.join(directory, "request-image.jpg");
  const fullFile = path.join(directory, "request-image.webp");
  const medFile = path.join(directory, "request-image.med.webp");
  const thumbFile = path.join(directory, "request-image.thumb.webp");
  const files = [sourceFile, fullFile, medFile, thumbFile];
  await Promise.all(files.map((file) => fs.writeFile(file, "image")));

  const originals = {
    storeFindOne: StoreProfile.findOne,
    storeCreate: StoreProfile.create,
    purchaseRequestCreate: PurchaseRequest.create
  };
  let storeCreates = 0;
  let purchaseRequestCreates = 0;
  StoreProfile.create = async (value) => { storeCreates += 1; return value; };
  PurchaseRequest.create = async (value) => { purchaseRequestCreates += 1; return value; };

  try {
    const route = storesRouter.stack.find((layer) => layer.route?.path === "/" && layer.route.methods.post);
    const handler = route.route.stack.at(-1).handle;
    const response = new EventEmitter();
    const result = { statusCode: 200, body: null };
    response.status = function status(code) { result.statusCode = code; return this; };
    response.json = function json(body) { result.body = body; return this; };
    const cleanup = registerRequestUploadCleanup({
      files: [{
        path: sourceFile,
        imageVariants: {
          full: "request-image.webp",
          med: "request-image.med.webp",
          thumb: "request-image.thumb.webp"
        }
      }]
    }, response);

    await handler({
      user: { id: "owner-id" },
      body: { storeType: "store", description: "x".repeat(1001) },
      files: [{ path: sourceFile }],
      storeRequestUploadCleanup: cleanup
    }, response);

    assert.equal(result.statusCode, 400);
    assert.equal(storeCreates, 0);
    assert.equal(purchaseRequestCreates, 0);
    response.emit("finish");
    await cleanup.waitForCleanup();
    for (const file of files) {
      await assert.rejects(fs.access(file), { code: "ENOENT" });
    }

    const existingStore = {
      _id: "store-id",
      userId: "owner-id",
      storeType: "store",
      storeName: "متجر تجريبي",
      businessActivity: "بيع بالتجزئة",
      description: "وصف محفوظ دون تغيير",
      status: "active",
      location: "",
      phone: "",
      email: ""
    };
    StoreProfile.findOne = () => query(existingStore);
    const editResponse = new EventEmitter();
    const editResult = { statusCode: 200, body: null };
    editResponse.status = function status(code) { editResult.statusCode = code; return this; };
    editResponse.json = function json(body) { editResult.body = body; return this; };
    const editFile = path.join(directory, "edit-image.jpg");
    await fs.writeFile(editFile, "new image");
    const editCleanup = registerRequestUploadCleanup({
      files: [{ path: editFile }]
    }, editResponse);
    const editRoute = storesRouter.stack.find((layer) => layer.route?.path === "/me" && layer.route.methods.patch);
    const editHandler = editRoute.route.stack.at(-1).handle;

    await editHandler({
      user: { id: "owner-id" },
      query: { storeType: "store" },
      body: { description: "x".repeat(1001) },
      files: { logo: [{ path: editFile }] },
      storeRequestUploadCleanup: editCleanup
    }, editResponse);

    assert.equal(editResult.statusCode, 400);
    assert.equal(existingStore.description, "وصف محفوظ دون تغيير");
    editResponse.emit("finish");
    await editCleanup.waitForCleanup();
    await assert.rejects(fs.access(editFile), { code: "ENOENT" });
  } finally {
    StoreProfile.findOne = originals.storeFindOne;
    StoreProfile.create = originals.storeCreate;
    PurchaseRequest.create = originals.purchaseRequestCreate;
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("successful requests retain referenced uploads and clean unreferenced request files", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "souqak-upload-retain-test-"));
  try {
    const sourceFile = path.join(directory, "request-image.jpg");
    const referencedFile = path.join(directory, "request-image.webp");
    const unusedFile = path.join(directory, "request-image.thumb.webp");
    await Promise.all([sourceFile, referencedFile, unusedFile].map((file) => fs.writeFile(file, "image")));

    const req = { files: [{ path: sourceFile }] };
    const res = new EventEmitter();
    const cleanup = registerRequestUploadCleanup(req, res);
    assert.equal(cleanup.addDerivedPath(referencedFile, sourceFile), true);
    assert.equal(cleanup.addDerivedPath(unusedFile, sourceFile), true);
    cleanup.retain(referencedFile);
    res.emit("finish");
    await cleanup.waitForCleanup();

    await assert.doesNotReject(fs.access(referencedFile));
    await assert.rejects(fs.access(unusedFile), { code: "ENOENT" });
    await assert.rejects(fs.access(sourceFile), { code: "ENOENT" });
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("cleanup failures are logged without logging filesystem paths", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "souqak-upload-cleanup-error-test-"));
  const sourceFile = path.join(directory, "request-image.jpg");
  const blockedPath = path.join(directory, "request-image.webp");
  const originalConsoleError = console.error;
  const loggedErrors = [];
  try {
    await fs.writeFile(sourceFile, "image");
    await fs.mkdir(blockedPath);
    console.error = (...args) => loggedErrors.push(args);

    const res = new EventEmitter();
    const cleanup = registerRequestUploadCleanup({ files: [{ path: sourceFile }] }, res);
    assert.equal(cleanup.addDerivedPath(blockedPath, sourceFile), true);
    res.emit("finish");
    await cleanup.waitForCleanup();

    assert.equal(loggedErrors.length, 1);
    assert.equal(loggedErrors[0][0], "Request upload cleanup failed.");
    assert.equal(loggedErrors[0][1].count, 1);
    assert.equal(JSON.stringify(loggedErrors).includes(directory), false);
  } finally {
    console.error = originalConsoleError;
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("uploads remain when the profile update is saved but a later populate step fails", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "souqak-upload-saved-profile-test-"));
  const uploadedLogo = path.join(directory, "new-logo.webp");
  await fs.writeFile(uploadedLogo, "image");

  const originals = {
    storeFindOne: StoreProfile.findOne,
    storeUpdate: StoreProfile.findByIdAndUpdate,
    storePopulate: StoreProfile.populate,
    subscriptionFindOne: StoreSubscription.findOne,
    cityFind: City.find,
    consoleError: console.error
  };
  const store = {
    _id: "store-id",
    userId: "owner-id",
    storeType: "store",
    storeName: "متجر تجريبي",
    businessActivity: "بيع بالتجزئة",
    description: "وصف قديم",
    status: "active",
    location: "",
    phone: "",
    email: ""
  };
  let persistedUpdate;
  const response = new EventEmitter();
  const result = { statusCode: 200, body: null };
  response.status = function status(code) { result.statusCode = code; return this; };
  response.json = function json(body) { result.body = body; return this; };
  const cleanup = registerRequestUploadCleanup({
    files: [{ path: uploadedLogo }]
  }, response);
  StoreProfile.findOne = () => query(store);
  StoreProfile.findByIdAndUpdate = (_id, update) => {
    persistedUpdate = update;
    return query({ ...store, ...update });
  };
  StoreProfile.populate = async () => { throw new Error("simulated populate failure"); };
  StoreSubscription.findOne = () => query({
    status: "active",
    planId: { type: "store", features: { customization: true } }
  });
  City.find = () => query([]);
  console.error = () => {};

  try {
    const route = storesRouter.stack.find((layer) => layer.route?.path === "/me" && layer.route.methods.patch);
    const handler = route.route.stack.at(-1).handle;
    await handler({
      user: { id: "owner-id" },
      query: { storeType: "store" },
      body: { description: "سطر محفوظ أول\n\nسطر محفوظ ثانٍ" },
      files: { logo: [{ path: uploadedLogo }] },
      storeRequestUploadCleanup: cleanup
    }, response);

    assert.equal(result.statusCode, 500);
    assert.equal(persistedUpdate.description, "سطر محفوظ أول\n\nسطر محفوظ ثانٍ");
    assert.equal(persistedUpdate.logo, path.relative(process.cwd(), uploadedLogo).replace(/\\/g, "/"));
    response.emit("finish");
    await cleanup.waitForCleanup();
    await assert.doesNotReject(() => fs.access(uploadedLogo));
  } finally {
    StoreProfile.findOne = originals.storeFindOne;
    StoreProfile.findByIdAndUpdate = originals.storeUpdate;
    StoreProfile.populate = originals.storePopulate;
    StoreSubscription.findOne = originals.subscriptionFindOne;
    City.find = originals.cityFind;
    console.error = originals.consoleError;
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("HTTP 200 draft retry retains a receipt and thumbnail referenced by the saved request", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "souqak-draft-receipt-200-test-"));
  const sourceFile = path.join(directory, "draft-receipt.jpg");
  const receiptFile = path.join(directory, "draft-receipt.webp");
  const thumbnailFile = path.join(directory, "draft-receipt.thumb.webp");
  const existingStore = {
    _id: "store-id",
    draftActionId: "draft-id",
    userId: "owner-id",
    storeType: "store",
    storeName: "متجر تجريبي",
    slug: "matjar-tajrebi",
    businessActivity: "معرض سيارات",
    description: "وصف محفوظ مسبقًا",
    status: "pending"
  };
  const existingPending = {
    _id: "request-id",
    draftActionId: "draft-id",
    storeProfile: "store-id",
    paymentReceipt: "receipts/draft-receipt.webp"
  };

  try {
    await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: { r: 120, g: 90, b: 80 }
      }
    }).jpeg().toFile(sourceFile);

    const { response, result, cleanup, counters } = await invokeDraftStoreRequest({
      sourceFile,
      existingStore,
      existingPending
    });

    assert.equal(result.statusCode, 200);
    assert.equal(counters.purchaseRequestCreates, 0);
    assert.equal(counters.draftUpdates, 1);
    response.emit("finish");
    await cleanup.waitForCleanup();
    await assert.doesNotReject(fs.access(receiptFile));
    await assert.doesNotReject(fs.access(thumbnailFile));
    await assert.rejects(fs.access(sourceFile), { code: "ENOENT" });
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("purchase-request failure does not delete an existing draft store or retain an unreferenced receipt", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "souqak-draft-receipt-failure-test-"));
  const sourceFile = path.join(directory, "draft-receipt.jpg");
  const receiptFile = path.join(directory, "draft-receipt.webp");
  const thumbnailFile = path.join(directory, "draft-receipt.thumb.webp");
  const existingStore = {
    _id: "store-id",
    draftActionId: "draft-id",
    userId: "owner-id",
    storeType: "store",
    storeName: "متجر محفوظ",
    slug: "matjar-mahfouth",
    businessActivity: "معرض سيارات",
    description: "وصف محفوظ مسبقًا",
    status: "pending"
  };
  const failure = new Error("simulated purchase request write failure");

  try {
    await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: { r: 80, g: 100, b: 120 }
      }
    }).jpeg().toFile(sourceFile);

    const { response, result, cleanup, counters } = await invokeDraftStoreRequest({
      sourceFile,
      existingStore,
      existingPending: null,
      purchaseRequestError: failure
    });

    assert.equal(result.statusCode, 500);
    assert.equal(counters.purchaseRequestCreates, 1);
    assert.equal(counters.storeDeletes, 0);
    assert.equal(existingStore.description, "وصف محفوظ مسبقًا");
    assert.equal(existingStore.storeName, "متجر محفوظ");
    response.emit("finish");
    await cleanup.waitForCleanup();
    await assert.rejects(fs.access(receiptFile), { code: "ENOENT" });
    await assert.rejects(fs.access(thumbnailFile), { code: "ENOENT" });
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
