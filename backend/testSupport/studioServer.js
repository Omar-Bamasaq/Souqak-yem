import fs from "node:fs/promises";
import path from "node:path";
import { once } from "node:events";
import express from "express";
import cookieParser from "cookie-parser";
import compression from "compression";
import mongoose from "mongoose";
import sharp from "sharp";
import { startReplica } from "./studioReplica.js";

export async function startStudioServer(executable, { storefront = false, owner = false } = {}) {
  if (!executable) throw new Error("Set SOUQAK_DESIGN_LOCAL_MONGOD to a local mongod executable");
  process.env.JWT_ACCESS_SECRET = "studio-fixture-access-secret-local-only";
  process.env.JWT_REFRESH_SECRET = "studio-fixture-refresh-secret-local-only";
  const cleanup = [];
  async function close() {
    for (const stop of cleanup.reverse()) await stop();
  }
  try {
    const directory = await startReplica({ after: callback => cleanup.push(callback) }, executable);
    const [
      { createStoreDesignRouters }, { default: stores }, { default: commerce }, { default: ads },
      { default: auth }, { csrfProtection }, { signAccessToken }, { default: User }, { default: Plan },
      { default: StoreProfile }, { default: StoreSubscription }, { default: Ad }, { default: Category }
    ] = await Promise.all([
      import("../src/routes/storeDesigns.js"), import("../src/routes/stores.js"), import("../src/routes/storeCommerce.js"), import("../src/routes/ads.js"),
      import("../src/middleware/auth.js"), import("../src/middleware/security.js"), import("../src/config/jwt.js"),
      import("../src/models/User.js"), import("../src/models/Plan.js"), import("../src/models/StoreProfile.js"),
      import("../src/models/StoreSubscription.js"), import("../src/models/Ad.js"), import("../src/models/Category.js")
    ]);
    const id = () => new mongoose.Types.ObjectId();
    const ids = Object.fromEntries(["seller", "limited", "shop", "family", "basic", "shopPlan", "familyPlan", "basicPlan", "category"].map(key => [key, id()]));
    const authUser = { _id: ids.seller, role: "seller", name: "مالك المتجر التجريبي", accountStatus: "active",
      ...(owner ? { phone: "777987654", phoneVerifiedAt: new Date() } : {}) };
    const limitedUser = { _id: ids.limited, role: "seller", name: "مالك الباقة الأساسية", accountStatus: "active" };
    const buyer = { _id: id(), role: "buyer", name: "زائر المتجر التجريبي", accountStatus: "active" };
    await User.collection.insertMany(storefront ? [authUser, limitedUser, buyer] : [authUser, limitedUser]);
    ids.textile = id();
    ids.empty = id();
    if (storefront) await Category.collection.insertOne({ _id: ids.textile, name: "المنسوجات", slug: "textile-studio" });
    await Category.collection.insertOne({ _id: ids.category, name: "مستلزمات المنزل", slug: "home-studio" });
    const features = { customization: true, advancedCustomization: true, cart: true, orders: true, discounts: true, pwa: true,
      ...(owner ? { inventory: true, analytics: true, delivery: true } : {}) };
    await Plan.collection.insertMany([
      { _id: ids.shopPlan, name: "الباقة المرنة", type: "store", features },
      { _id: ids.familyPlan, name: "إبداع", type: "family-production", features: { ...features, discounts: false } },
      { _id: ids.basicPlan, name: "أساسية", type: "store", features: { customization: true } }
    ]);
    const now = new Date();
    const endDate = new Date(now.getTime() + 86400000);
    const storeProfiles = [
      ["shop", "seller", "shopPlan", "store", "studio-shop", "سدر للبيت"],
      ["family", "seller", "familyPlan", "family-production", "studio-family", "صنع في البيت"],
      ["basic", "limited", "basicPlan", "store", "studio-basic", "المتجر الأساسي"]
    ];
    if (storefront) storeProfiles.push(["empty", "limited", "basicPlan", "store", "studio-empty", "واجهة بتجربة فارغة"]);
    for (const [key, owner, plan, type, slug, name] of storeProfiles) {
      await StoreProfile.collection.insertOne({
        _id: ids[key], userId: ids[owner], storeType: type, slug, storeName: name, status: "active",
        businessActivity: "تصاميم منزلية", description: "قطع مختارة بتفاصيل هادئة للبيت.", cover: key === "empty" ? undefined : "studio-demo.webp",
        selectedCategories: storefront ? [ids.category, ids.textile] : [ids.category],
        ...(storefront ? { phone: "+967712345678", whatsapp: [{ value: "+967712345678" }] } : {}),
        advancedCustomization: {
          theme: "custom", primaryColor: "#176b61", secondaryColor: "#142d35",
          hero: { title: "تفاصيل تجعل البيت أقرب لك", text: "قطع مختارة لكل زاوية.", image: "uploads/studio-demo.webp" },
          story: { text: "مجموعة منزلية بنفَس يمني." },
          sectionOrder: ["hero", "featuredProducts", "products", "story", "intro"], hiddenSections: ["intro"]
        }
      });
      await StoreSubscription.collection.insertOne({
        storeId: ids[key], userId: ids[owner], planId: ids[plan], status: "active", startDate: now, endDate, createdAt: now
      });
      if (key === "empty") continue;
      await Ad.collection.insertMany([
        { storeProfileId: ids[key], userId: ids[owner], title: "إناء خزفي", price: 2500, currency: "YER", status: "approved",
          categoryId: ids.category, expiresAt: endDate, adType: "sell", isAvailable: true, images: ["studio-demo.webp"], featured: true, discountEnabled: true, discountType: "percentage", discountValue: 20, createdAt: now },
        { storeProfileId: ids[key], userId: ids[owner], title: "نسيج طبيعي", price: 3500, currency: "YER", status: "approved",
          categoryId: storefront ? ids.textile : ids.category, expiresAt: endDate, adType: "sell", isAvailable: true, images: [storefront ? "studio-textile.webp" : "studio-demo.webp"], createdAt: now }
      ]);
    }
    if (storefront) await Ad.collection.insertOne({
      storeProfileId: ids.shop, userId: ids.seller, title: "قطعة منزلية طويلة العنوان " + "تفاصيلمتصلة".repeat(8),
      price: 123456789.75, currency: "YER", status: "approved", categoryId: ids.category,
      expiresAt: endDate, adType: "sell", isAvailable: true, images: [], createdAt: new Date(now.getTime() - 3000)
    });
    if (owner) {
      const [{ default: SystemSettings }] = await Promise.all([
        import("../src/models/SystemSettings.js"), import("../src/models/Governorate.js"), import("../src/models/City.js")
      ]);
      await SystemSettings.create({ adReviewMode: "auto", adReviewDelayMinutes: 0, welcomePromotion: { enabled: false } });
      ids.tracked = id();
      ids.bank = id();
      const { default: Order } = await import("../src/models/Order.js");
      const setting = { customCityName: "صنعاء", activityKey: undefined };
      await StoreProfile.collection.updateOne({ _id: ids.shop }, { $set: { ...setting,
        bankAccounts: [{ _id: ids.bank, bankName: "البنك التجريبي", accountHolderName: "اسم اصطناعي", accountNumber: "000991", currency: "YER" }] } });
      await Ad.collection.insertOne({ _id: ids.tracked, storeProfileId: ids.shop, userId: ids.seller, title: "سلة منسوجة للمخزون",
        categoryId: ids.category, createdAt: new Date(now.getTime() + 5000), updatedAt: now, price: 1400, currency: "YER_SANAA",
        status: "approved", inventoryEnabled: true, stockQuantity: 4, isAvailable: true, images: ["studio-demo.webp"],
        expiresAt: endDate, adType: "sell" });
      await Ad.collection.insertMany(Array.from({ length: 14 }, (_, index) => ({
        storeProfileId: ids.shop, userId: ids.seller, title: `منتج اصطناعي ${String(index + 1).padStart(2, "0")}`,
        categoryId: ids.textile, price: 900 + index, currency: "YER_SANAA", status: "approved", isAvailable: true,
        createdAt: new Date(now.getTime() - (index + 7) * 1000), updatedAt: now, expiresAt: endDate, adType: "sell", images: []
      })));
      await Order.collection.insertMany(Array.from({ length: 15 }, (_, index) => ({
        orderType: "store", storeProfileId: ids.shop, seller: ids.seller, buyer: buyer._id,
        items: [{ productId: ids.tracked, title: "سلة منسوجة", price: 100 + index, currency: index % 2 ? "SAR" : "YER", quantity: 1, subtotal: 100 + index }],
        currency: index % 2 ? "SAR" : "YER", amount: 100 + index, totalAmount: 100 + index, total: 100 + index,
        status: index === 14 ? "cancelled" : "completed", createdAt: new Date(now.getTime() - (index + 1) * 60000)
      })));
    }
    const art = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480" viewBox="0 0 800 480"><rect width="800" height="480" fill="#d7dcc8"/><circle cx="595" cy="138" r="124" fill="#e5c592"/><path d="M0 380q190-120 366 0t434-45v145H0" fill="#9db59a"/><rect x="315" y="224" width="134" height="175" rx="46" fill="#ad654f"/><ellipse cx="382" cy="225" rx="67" ry="17" fill="#824d3d"/><path d="M358 211q-63-93-116-115m125 115q44-117 80-136m-72 131q80-74 139-82" stroke="#46694f" stroke-width="7" fill="none" stroke-linecap="round"/></svg>');
    const uploadFixture = path.join(directory, "studio-demo.webp");
    const cover = await sharp(art).webp({ quality: 82 }).toBuffer();
    await fs.writeFile(uploadFixture, cover);

    const textile = storefront
      ? await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="550" height="460"><defs><pattern id="p" width="46" height="46" patternUnits="userSpaceOnUse"><rect width="46" height="46" fill="#e5b98b"/><path d="M23 0 46 23 23 46 0 23Z" fill="#916a54"/><circle cx="23" cy="23" r="6" fill="#edd3ac"/></pattern></defs><rect width="550" height="460" fill="#f1e2cc"/><rect x="73" y="54" width="404" height="350" rx="35" fill="url(#p)"/></svg>')).webp().toBuffer()
      : null;
    const app = express();
    if (owner) {
      const uploads = path.join(directory, "owner-uploads");
      await fs.mkdir(path.join(uploads, "receipts"), { recursive: true });
      app.set("uploadsDirectory", uploads);
    }
    if (storefront) app.use(compression());
    app.use(cookieParser(), express.json());
    app.use("/api", csrfProtection);
    app.get("/api/csrf-token", (req, res) => res.json({ csrfToken: req.csrfToken }));
    app.get("/api/auth/me", auth, (req, res) => res.json({ ...req.user, _id: req.user.id }));
    const routers = createStoreDesignRouters({ mediaDirectory: path.join(directory, "private-design-media") });
    app.use("/api/store-designs", routers.owner);
    app.use("/api/stores", stores);
    app.use("/api/store-commerce", commerce);
    app.use("/api/ads", ads);
    app.use("/uploads", routers.files);
    if (owner) app.use("/uploads", (await import("../src/routes/files.js")).default);
    app.get("/uploads/studio-demo.webp", (_req, res) => res.type("image/webp").send(cover));
    if (storefront) app.get("/uploads/studio-textile.webp", (_req, res) => res.type("image/webp").send(textile));
    app.get("/api/ads/welcome-promotion/summary", (_req, res) => res.json(null));
    app.use("/api", (_req, res) => res.json([]));
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    cleanup.push(() => {
      server.closeAllConnections();
      return new Promise(resolve => server.close(resolve));
    });
    return {
      origin: `http://127.0.0.1:${server.address().port}`,
      users: {
        seller: { user: authUser, token: signAccessToken({ userId: String(ids.seller) }) },
        limited: { user: limitedUser, token: signAccessToken({ userId: String(ids.limited) }) }
      },
      ids, uploadFixture, close,
      buyer: { user: buyer, token: signAccessToken({ userId: String(buyer._id) }) },
      mountSite: async output => {
        const { createStorePwaAppRouter } = await import("../src/routes/storePwaApp.js");
        const origin = `http://127.0.0.1:${server.address().port}`;
        const pwa = createStorePwaAppRouter({ origin, assetOrigin: origin });
        app.use("/store", (req, res, next) => /^\/[a-f\d]{24}(?:\/|$)/i.test(req.path) ? pwa(req, res, next) : next());
        app.use(express.static(output));
        app.get("*", (_req, res) => res.sendFile(path.join(output, "index.html")));
      },
      updateStore: (key, update) => StoreProfile.collection.updateOne({ _id: ids[key] }, { $set: update }),
      updateSubscription: (key, update) => StoreSubscription.collection.updateOne({ storeId: ids[key] }, { $set: update })
    };
  } catch (error) {
    await close();
    throw error;
  }
}
