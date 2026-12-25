import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateExperimentMetric,
  fisherExactTwoSided
} from "../src/utils/adminCampaignExperimentStats.js";
import {
  selectAdministrativeCampaignExperimentVariant
} from "../src/services/adminCampaignExperiments.js";

test("experiment allocations use a stable, weighted server-side identity bucket", () => {
  const experiment = { _id: "experiment-1" };
  const revision = {
    _id: "revision-1",
    variants: [
      { key: "control", allocation: 30, revisionId: "campaign-revision-a" },
      { key: "test", allocation: 70, revisionId: "campaign-revision-b" }
    ]
  };
  const firstAssignment = selectAdministrativeCampaignExperimentVariant(experiment, revision, "opaque-subject-a");
  assert.equal(
    selectAdministrativeCampaignExperimentVariant(experiment, revision, "opaque-subject-a").key,
    firstAssignment.key
  );

  let testAssignments = 0;
  for (let index = 0; index < 10_000; index += 1) {
    if (selectAdministrativeCampaignExperimentVariant(experiment, revision, `opaque-subject-${index}`).key === "test") {
      testAssignments += 1;
    }
  }
  assert.ok(testAssignments > 6_700 && testAssignments < 7_300, `unexpected allocation count ${testAssignments}`);
});

test("Fisher exact comparison requires valid integer counts and returns the two-sided probability", () => {
  const pValue = fisherExactTwoSided({
    successesA: 1,
    failuresA: 5,
    successesB: 9,
    failuresB: 5
  });
  assert.ok(Math.abs(pValue - 0.14087) < 0.0001);
  assert.equal(fisherExactTwoSided({
    successesA: 0,
    failuresA: 20,
    successesB: 0,
    failuresB: 20
  }), 1);
  assert.throws(() => fisherExactTwoSided({
    successesA: 1.5,
    failuresA: 1,
    successesB: 0,
    failuresB: 1
  }), /integer counts/);
});

test("experiment metric uses unique viewers as its denominator and represents no data explicitly", () => {
  assert.equal(calculateExperimentMetric({ metric: "unique_ctr", views: 100, successes: 8 }), 0.08);
  assert.equal(calculateExperimentMetric({ metric: "unique_conversion_rate", views: 0, successes: 0 }), null);
  assert.throws(() => calculateExperimentMetric({ metric: "unique_ctr", views: 3, successes: 4 }), /invalid/);
});
