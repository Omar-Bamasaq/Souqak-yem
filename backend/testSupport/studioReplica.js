import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import mongoose from "mongoose";

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

export async function startReplica(t, executable) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "souqak-design-replica-"));
  const db = path.join(directory, "db");
  await fs.mkdir(db);
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const host = `127.0.0.1:${port}`;
  const logPath = path.join(directory, "mongod.log");
  const child = spawn(executable, ["--dbpath", db, "--bind_ip", "127.0.0.1", "--port", String(port),
    "--replSet", "design-test", "--logpath", logPath], { windowsHide: true, stdio: "ignore" });
  let launchError;
  child.on("error", error => { launchError = error; });
  const exited = once(child, "exit").catch(() => {});
  t.after(async () => {
    await mongoose.disconnect();
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      child.kill();
      await exited;
    }
  });

  async function command(operation) {
    const admin = new mongoose.mongo.MongoClient(`mongodb://${host}/admin?directConnection=true`, { serverSelectionTimeoutMS: 600 });
    try {
      await admin.connect();
      return await admin.db().command(operation);
    } finally {
      await admin.close();
    }
  }

  let ready = false;
  for (let attempt = 0; attempt < 35; attempt++) {
    if (launchError || child.exitCode !== null) break;
    try {
      await command({ replSetInitiate: { _id: "design-test", members: [{ _id: 0, host }] } });
      ready = true;
      break;
    } catch (error) {
      if (error.codeName === "AlreadyInitialized") { ready = true; break; }
      if (!["MongoServerSelectionError", "MongoNetworkError", "MongoTopologyClosedError"].includes(error.name)) throw error;
      await wait(175);
    }
  }
  if (!ready) throw launchError || new Error(`Local replica did not start. Log: ${logPath}`);
  for (let attempt = 0; attempt < 80; attempt++) {
    let primary;
    try {
      primary = (await command({ hello: 1 })).isWritablePrimary;
    } catch (error) {
      if (!["MongoServerSelectionError", "MongoNetworkError", "MongoTopologyClosedError"].includes(error.name)) throw error;
    }
    if (primary) {
      await mongoose.connect(`mongodb://${host}/souqak_design_test?replicaSet=design-test`, {
        autoIndex: false, serverSelectionTimeoutMS: 3000
      });
      return directory;
    }
    await wait(150);
  }
  throw new Error(`Local replica did not elect a primary. Log: ${logPath}`);
}
