import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { localSecrets, seedAuthFixtures } from './local-auth-fixtures.mjs';
import { seedMarketplace } from './local-market-fixtures.mjs';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const script = fileURLToPath(import.meta.url);
const mobile = path.resolve(path.dirname(script), '..');
const repo = path.dirname(mobile);
const backend = path.join(repo, 'backend');
const profile = currentLocalTestProfile();
const local = fileURLToPath(profile.local);
const work = path.join(local, 'server');
const host = '127.0.0.1';
const { apiPort, mongoPort, mongo: replicaUri } = profile;
const require = createRequire(path.join(backend, 'package.json'));

function assertNoEnvironmentFiles() {
  for (const folder of [repo, backend, local, work]) {
    for (const name of ['.env', '.env.local']) {
      if (existsSync(path.join(folder, name))) {
        throw new Error(`Move this local run to a checkout without runtime environment files: ${folder}/${name}`);
      }
    }
  }
}

function isolateServer() {
  if (process.cwd() !== work || process.env.NODE_ENV !== 'development' ||
      process.env.MONGODB_URI !== replicaUri || process.env.PORT !== String(apiPort)) {
    throw new Error('Start the local API through its supervisor.');
  }
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const options = Array.isArray(args[0]) ? args[0][0] : args[0];
    if (options?.host !== host || Number(options?.port) !== mongoPort) {
      throw new Error('Local API blocks outbound sockets except its dedicated MongoDB.');
    }
    return connect.apply(this, args);
  };
  const listen = net.Server.prototype.listen;
  net.Server.prototype.listen = function (options, callback) {
    if (Number(options?.port) !== apiPort || options.host !== host) {
      throw new Error('Unexpected listener in local API.');
    }
    return listen.call(this, apiPort, host, callback);
  };
  globalThis.fetch = async () => { throw new Error('Outbound fetch is disabled in the local API.'); };
}

async function assertPortFree(port) {
  await new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.once('error', reject);
    listener.listen(port, host, () => listener.close(resolve));
  });
}

async function supervise() {
  for (const port of [mongoPort, apiPort]) await assertPortFree(port);
  const { MongoClient, ObjectId, Decimal128 } = require('mongoose').mongo;
  const dbPath = path.join(local, 'mongo');
  mkdirSync(dbPath, { recursive: true });
  mkdirSync(work, { recursive: true });
  const secrets = localSecrets(path.join(local, 'auth-local.json'));
  const system = Object.fromEntries(['PATH', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP'].flatMap(
    (name) => process.env[name] ? [[name, process.env[name]]] : [],
  ));
  const mongo = spawn(process.env.SOUQAK_LOCAL_MONGOD || 'mongod', [
    '--bind_ip', host, '--port', String(mongoPort), '--dbpath', dbPath, '--replSet', 'souqak-local',
    '--logpath', path.join(local, 'mongo.log'), '--logappend',
    '--setParameter', 'diagnosticDataCollectionEnabled=false',
  ], { cwd: local, env: system, stdio: 'inherit', windowsHide: true });
  let mongoFailure;
  mongo.on('error', (error) => { mongoFailure = error; });
  let server;
  const shutdown = () => { server?.kill(); mongo.kill(); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('message', (message) => {
    if (message === 'stop-local-test') shutdown();
  });
  try {
    let connected = false;
    for (let attempt = 0; attempt < 30 && !connected; attempt++) {
      if (mongoFailure || mongo.exitCode !== null) throw mongoFailure ?? new Error('Dedicated MongoDB exited.');
      const client = new MongoClient(replicaUri, { serverSelectionTimeoutMS: 400 });
      try {
        await client.connect();
        const adminDb = client.db('admin');
        const hello = await adminDb.command({ hello: 1 });
        if (!hello.setName) {
          try {
            await adminDb.command({ replSetInitiate: { _id: 'souqak-local', members: [{ _id: 0, host: `${host}:${mongoPort}` }] } });
          } catch (error) {
            if (error.codeName !== 'AlreadyInitialized') throw error;
          }
        }
        if (!hello.setName || !hello.isWritablePrimary) {
          await sleep(300);
          continue;
        }
        const categories = client.db().collection('categories');
        const samples = ['إلكترونيات تجريبية', 'مركبات تجريبية', 'أثاث تجريبي'];
        await categories.bulkWrite(samples.map((name, sortOrder) => {
          const slug = `nat-003-sample-${sortOrder + 1}`;
          return { updateOne: { filter: { slug }, update: { $setOnInsert: {
            name, slug, sortOrder, status: 'active', parentId: null, adCount: 0,
          } }, upsert: true } };
        }));
        if (process.argv.includes('--auth-fixtures')) {
          for (const modelName of ['User', 'PhoneVerificationRequest', 'OtpCode', 'AuthSession']) {
            const { default: model } = await import(pathToFileURL(path.join(backend, 'src', 'models', modelName + '.js')).href);
            const indexes = model.schema.indexes().map(([key, { _autoIndex, ...options }]) => ({ key, ...options }));
            await client.db().collection(model.collection.name).createIndexes(indexes);
          }
          await client.db().collection('systemsettings').updateOne({}, {
            $setOnInsert: { singletonKey: 'global', referralProgram: { programEnabled: true } },
          }, { upsert: true });
          await seedAuthFixtures(client.db(), { bcrypt: require('bcryptjs'), ObjectId, password: secrets.password });
        }
        if (process.argv.includes('--market-fixtures')) {
          const { default: ratings } = await import(pathToFileURL(path.join(backend, 'src', 'models', 'BookingServiceRating.js')).href);
          await client.db().collection(ratings.collection.name).createIndexes(
            ratings.schema.indexes().map(([key, { _autoIndex, ...options }]) => ({ key, ...options })),
          );
          await seedMarketplace(client.db(), {
            sharp: require('sharp'), uploads: path.join(backend, 'uploads'), Decimal128,
          });
        }
        connected = true;
      } catch (error) {
        if (error.name !== 'MongoServerSelectionError' || attempt === 29) throw error;
        await sleep(300);
      } finally {
        await client.close();
      }
    }
    if (!connected) throw new Error('Dedicated MongoDB replica did not elect a primary.');
    server = spawn(process.execPath, [script, '--server'], {
      cwd: work,
      env: {
        ...system, SOUQAK_LOCAL_TEST_PROFILE: process.env.SOUQAK_LOCAL_TEST_PROFILE ?? '',
        SOUQAK_LOCAL_TEST_RUN: process.env.SOUQAK_LOCAL_TEST_RUN ?? '', NODE_ENV: 'development', HOST: host, PORT: String(apiPort), MONGODB_URI: replicaUri,
        JWT_SECRET: secrets.access, JWT_REFRESH_SECRET: secrets.refresh,
        PHONE_VERIFICATION_HMAC_SECRET: secrets.refresh,
        FRONTEND_ORIGIN: 'http://localhost:8081', FRONTEND_URL: 'http://localhost:8081',
        BACKEND_URL: `http://${host}:${apiPort}`, SEO_RENDER_CACHE_ENABLED: 'false',
      },
      stdio: 'inherit', windowsHide: true,
    });
    process.send?.('local-test-server-spawned');
    const signal = await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.once('exit', (code) => resolve(code ?? 0));
    });
    process.exitCode = signal;
  } finally {
    shutdown();
    if (process.connected) process.disconnect();
  }
}

assertNoEnvironmentFiles();
if (process.argv[2] === '--server') {
  isolateServer();
  const { app } = await import(pathToFileURL(path.join(backend, 'src/index.js')).href);
  const mail = require('nodemailer').createTransport({ jsonTransport: true });
  app.locals.sendPasswordResetEmail = async (email, code) => {
    if (!email.endsWith('@example.invalid')) throw new Error('Local mail is limited to fixture addresses.');
    const message = await mail.sendMail({ from: 'local@example.invalid', to: email, subject: 'Souqak local test', text: code });
    writeFileSync(path.join(local, 'test-mail.json'), message.message, { mode: 0o600 });
  };
} else {
  await supervise();
}
