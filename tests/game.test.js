
import assert from "node:assert/strict";
import {
  makeAllObjects,
  getTrainingObjects,
  getUnseenObjects,
  objectName
} from "../src/objects.js";
import { followsRule } from "../src/rules.js";
import { buildExperiment } from "../src/experiment.js";

// check that basic AND and OR rules work
const redCircle = {
  color: "red",
  shape: "circle",
  pattern: "solid"
};
const blueCircle = {
  color: "blue",
  shape: "circle",
  pattern: "solid"
};

const red = { type: "feature", dim: "color", value: "red" };
const circle = { type: "feature", dim: "shape", value: "circle" };

const andRule = { type: "and", parts: [red, circle] };
const orRule = { type: "or", parts: [red, circle] };

assert.equal(followsRule(andRule, redCircle), true);
assert.equal(followsRule(andRule, blueCircle), false);
assert.equal(followsRule(orRule, blueCircle), true);

// make sure the unseen objects are not used during training
assert.equal(makeAllObjects().length, 64);
assert.equal(getTrainingObjects().length, 48);
assert.equal(getUnseenObjects().length, 16);

const trainingNames = new Set(
  getTrainingObjects().map(objectName)
);

for (const object of getUnseenObjects()) {
  assert.equal(trainingNames.has(objectName(object)), false);
}


// test random experiments for each group
const groups = ["AND", "OR", "MIX", "CONTROL"];
for (const group of groups) {  for (let run = 0; run < 30; run++) {
    const experiment = buildExperiment(group);
    assert.equal(experiment.trials.length, 108);

    for (const trial of experiment.trials) {

      if (trial.kind === "choice") {
        assert.equal(trial.options.length, 4);

        // check that the 4 choices are different
        assert.equal(
          new Set(trial.options.map(objectName)).size,
          4
        );

        // only one choice should match the hidden rule
        const correct = trial.options.filter(object =>
          followsRule(trial.rule, object)
        );

        assert.equal(correct.length, 1);
        assert.equal(
          followsRule(trial.rule, trial.options[trial.correctIndex]),
          true
        );
      }

      if (trial.kind === "yesno") {
        const object = trial.options[0];

        // generalisation trials should not give feedback
        assert.equal(trial.feedback, false);
        assert.equal(trainingNames.has(objectName(object)), false);

        const expected = followsRule(trial.rule, object) ? "yes" : "no";
        assert.equal(trial.correctAnswer, expected);
      }

      // operator training should not use the left-out feature
      if (trial.phase === "operator") {
        assert.equal(
          trial.ruleDims.includes(experiment.leftOutDim),
          false
        );
      }

      // new-feature transfer should include the left-out feature
      if (
        trial.phase === "transfer" &&
        trial.featureFamiliarity === "new"
      ) {
        assert.equal(
          trial.ruleDims.includes(experiment.leftOutDim),
          true
        );
      }
    }
  }

  console.log(group + ": 30 experiment sequences passed");
}

console.log("All tests passed!");
