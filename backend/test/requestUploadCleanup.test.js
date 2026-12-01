import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import City from "../src/models/City.js";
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
    storeCreate: StoreProfile.create
  };
  let storeCreates = 0;
  StoreProfile.create = async (value) => { storeCreates += 1; return value; };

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
