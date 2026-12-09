import test from "node:test";
import assert from "node:assert/strict";
import { findRecovery, getRecovery, moveElement, recoveryKey, resolveRecovery, sameDesign } from "../src/studio/studioDesign.js";

const catalog = { type: "catalog", id: "products", enabled: true, props: {} };
const other = { type: "text", id: "first", enabled: true, props: { title: "نص" } };
const draft = { schemaVersion: 1, templateId: "market", sections: [other, catalog] };

test("moving the catalog is allowed without mutating or hiding it", () => {
  assert.deepEqual(moveElement(draft, 1, 0).sections, [catalog, other]);
  assert.deepEqual(draft.sections, [other, catalog]);
  assert.equal(moveElement(draft, 1, 2), draft);
});

test("recovery isolates account and store and keeps unsubmitted edits across revisions", () => {
  const key = recoveryKey("first-account", "shop");
  const stored = { design: { ...draft, templateId: "editorial" }, revision: 3 };
  const repo = { getItem: current => current === key ? JSON.stringify(stored) : null };
  assert.equal(getRecovery(repo, recoveryKey("first-account", "family")), null);
  assert.equal(getRecovery(repo, recoveryKey("another-account", "shop")), null);
  const hydrated = resolveRecovery({ draft, draftRevision: 4 }, getRecovery(repo, key));
  assert.equal(hydrated.design.templateId, "editorial");
  assert.equal(hydrated.conflict, true);
  assert.equal(hydrated.revision, 4);
});

test("recovery preserves a pending publish key after the server has advanced", () => {
  const pending = { key: "local-idempotency", revision: 3, restoreId: null };
  const hydrated = resolveRecovery({ draft, draftRevision: 4 }, { design: draft, revision: 3, pending });
  assert.equal(hydrated.conflict, false);
  assert.deepEqual(hydrated.pending, pending);
  assert.equal(sameDesign(draft, { sections: draft.sections, templateId: "market", schemaVersion: 1 }), true);
});

test("recovery can adopt the latest local session without matching another store's key", () => {
  const scope = recoveryKey("first-account", "shop");
  const choices = {
    [scope + ":older"]: JSON.stringify({ design: draft, revision: 1, savedAt: 20 }),
    [scope + ":newer"]: JSON.stringify({ design: draft, revision: 2, savedAt: 30 }),
    [recoveryKey("first-account", "family") + ":unrelated"]: JSON.stringify({ design: draft, revision: 3, savedAt: 40 })
  };
  const mock = { length: Object.keys(choices).length, key: index => Object.keys(choices)[index], getItem: key => choices[key] || null };
  assert.equal(findRecovery(mock, scope, scope + ":new-window").value.revision, 2);
  assert.equal(findRecovery(mock, scope, scope + ":older").value.revision, 1);
});
