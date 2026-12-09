import assert from "node:assert/strict";
import mongoose from "mongoose";
import {applyIndexPlan,buildIndexPlan,loadApplicationModels} from "./src/scripts/prelaunchIndexes.js";
import {verifyIndexPlan} from "./src/scripts/prelaunchIndexVerification.js";
const [operation,port="27031"]=process.argv.slice(2);
const client=new mongoose.mongo.MongoClient(`mongodb://127.0.0.1:${port}/?directConnection=true&replicaSet=rc`);
try {
 await client.connect();
 const db=client.db("synthetic_rc");
 const plan=buildIndexPlan(await loadApplicationModels());
 const proof=plan.find(({modelName})=>modelName==="StoreDesign").collectionName;
 if(operation==="seed"){
  for(const {collectionName} of plan) await db.createCollection(collectionName);
  await applyIndexPlan(plan,db);
  const session=client.startSession();
  try {
   await session.withTransaction(()=>db.collection(proof).insertOne({_id:"synthetic",published:true},{session}));
  } finally {await session.endSession();}
 }
 const result=await verifyIndexPlan(plan,db);
 assert.ok(result.success,JSON.stringify(result.summary));
 assert.equal((await db.collection(proof).findOne({_id:"synthetic"})).published,true);
 console.log(operation,result.summary);
} finally {await client.close();}
