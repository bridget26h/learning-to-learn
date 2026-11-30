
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

 // check that AND/OR rules are not repeated in reverse order
function ruleKey(rule) {
    if (rule.type === 'feature') {
        return rule.dim + ':' + rule.value;
    }

    const parts = rule.parts.map(ruleKey).sort();
    return rule.type + '(' + parts.join(',') + ')';
}

for (const group of ['AND', 'OR', 'MIX', 'CONTROL']) {
    for (let run = 0; run < 100; run++) {
        const experiment = buildExperiment(group);

        const operatorRules = experiment.trials
            .filter(trial => trial.phase === 'operator')
            .filter(trial => trial.trial_kind === 'choice');

        const uniqueRules = new Map();

        for (const trial of operatorRules) {
            const rule = trial.rule_json;

            // use each rule number once
            if (!uniqueRules.has(trial.rule_number)) {
                uniqueRules.set(trial.rule_number, rule);
            }
        }

        const keys = [...uniqueRules.values()].map(ruleKey);

        if (new Set(keys).size !== keys.length) {
            throw new Error('Duplicate operator rules in ' + group);
        }
    }
}

console.log('Duplicate rule check passed!');
