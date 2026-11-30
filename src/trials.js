import {
    DIMENSIONS, VALUES, getTrainingObjects,
    getUnseenObjects, objectName, countSharedFeatures
} from './objects.js';

import { followsRule, ruleFeatures } from './rules.js';
import { pickRandom, shuffle } from './helpers.js';

const NUMBER_OF_OPTIONS = 4;


// count how many parts of a rule an object matches
function countMatchingFeatures(rule, object) {
    let count = 0;

    for (const feature of ruleFeatures(rule)) {
        if (object[feature.dim] === feature.value) {
            count++;
        }
    }

    return count;
}


// wrong answers should look somewhat similar to the correct one
function trickiness(rule, object, correctObject) {
    return 2 * countMatchingFeatures(rule, object)
        + countSharedFeatures(object, correctObject);
}


// choose an object that follows the rule
function pickCorrectObject(rule, followers, trialInRule, usedNames) {
    let candidates = followers;

    // for OR rules, alternate between objects matching each part
    if (rule.type === 'or') {
        const targetPart = rule.parts[trialInRule % 2];
        const otherPart = rule.parts[(trialInRule + 1) % 2];

        const onlyTarget = followers.filter(function (object) {
            return followsRule(targetPart, object)
                && !followsRule(otherPart, object);
        });

        if (onlyTarget.length > 0) {
            candidates = onlyTarget;
        }
    }

    // try not to repeat correct objects within the same rule
    const notUsedYet = candidates.filter(function (object) {
        return !usedNames.includes(objectName(object));
    });

    if (notUsedYet.length > 0) {
        candidates = notUsedYet;
    }

    return pickRandom(candidates);
}


// choose two tricky wrong answers and one random wrong answer
function pickWrongObjects(rule, nonFollowers, correctObject) {
    const shuffled = shuffle(nonFollowers);

    shuffled.sort(function (a, b) {
        return trickiness(rule, b, correctObject)
            - trickiness(rule, a, correctObject);
    });

    const tricky = shuffled.slice(0, 2);
    const rest = shuffled.slice(2);
    const randomOne = pickRandom(rest);

    return [tricky[0], tricky[1], randomOne];
}


// make a trial with four choices and one correct answer
export function makeChoiceTrial(rule, trialInRule, correctPosition, usedNames) {
    const objects = getTrainingObjects();

    const followers = objects.filter(function (object) {
        return followsRule(rule, object);
    });

    const nonFollowers = objects.filter(function (object) {
        return !followsRule(rule, object);
    });

    const correctObject = pickCorrectObject(
        rule, followers, trialInRule, usedNames
    );

    const wrongObjects = shuffle(
        pickWrongObjects(rule, nonFollowers, correctObject)
    );

    // put the correct object in the planned position
    const options = wrongObjects.slice();
    options.splice(correctPosition, 0, correctObject);

    const tags = [];

    for (const object of options) {
        if (object === correctObject) {
            tags.push('correct');
        } else if (
            countMatchingFeatures(rule, object) > 0 ||
            countSharedFeatures(object, correctObject) >= 2
        ) {
            tags.push('near_miss');
        } else {
            tags.push('random');
        }
    }

    return {
        kind: 'choice',
        options: options,
        optionTags: tags,
        correctIndex: correctPosition,
        feedback: true
    };
}


// calibration trials help measure what rules people initially prefer
// two examples share two features but differ on the third
export function makeCalibrationTrial(dim1, dim2) {
    const dim3 = DIMENSIONS.filter(function (dim) {
        return dim !== dim1 && dim !== dim2;
    })[0];

    const objects = getTrainingObjects();

    function findObject(test) {
        const matches = objects.filter(test);

        if (matches.length === 0) {
            return null;
        }

        return pickRandom(matches);
    }

    // try different feature combinations until all choices are possible
    for (let attempt = 0; attempt < 200; attempt++) {
        const value1 = pickRandom(VALUES[dim1]);
        const value2 = pickRandom(VALUES[dim2]);
        const third = shuffle(VALUES[dim3]);

        const example1 = findObject(function (object) {
            return object[dim1] === value1
                && object[dim2] === value2
                && object[dim3] === third[0];
        });

        const example2 = findObject(function (object) {
            return object[dim1] === value1
                && object[dim2] === value2
                && object[dim3] === third[1];
        });

        const both = findObject(function (object) {
            return object[dim1] === value1
                && object[dim2] === value2
                && object[dim3] === third[2];
        });

        const onlyFirst = findObject(function (object) {
            return object[dim1] === value1
                && object[dim2] !== value2
                && object[dim3] !== third[0]
                && object[dim3] !== third[1];
        });

        const onlySecond = findObject(function (object) {
            return object[dim1] !== value1
                && object[dim2] === value2
                && object[dim3] !== third[0]
                && object[dim3] !== third[1];
        });

        const neither = findObject(function (object) {
            return object[dim1] !== value1
                && object[dim2] !== value2
                && object[dim3] === third[0];
        });

        if (example1 && example2 && both && onlyFirst && onlySecond && neither) {
            const choices = shuffle([
                { object: both, tag: 'both' },
                { object: onlyFirst, tag: 'only_' + dim1 },
                { object: onlySecond, tag: 'only_' + dim2 },
                { object: neither, tag: 'neither' }
            ]);

            return {
                kind: 'calibration',
                examples: [example1, example2],
                options: choices.map(function (choice) {
                    return choice.object;
                }),
                optionTags: choices.map(function (choice) {
                    return choice.tag;
                }),
                correctIndex: null,
                feedback: false
            };
        }
    }

    throw new Error('Could not make a calibration trial');
}


// test uf people can apply a rule to unseen objects
// these trials have no feedback
export function makeYesNoTrials(rule, howMany) {
    const unseen = getUnseenObjects();

    const followers = shuffle(unseen.filter(function (object) {
        return followsRule(rule, object);
    }));

    const nonFollowers = shuffle(unseen.filter(function (object) {
        return !followsRule(rule, object);
    }));

    // prioritise wrong examples that partly match the rule
    nonFollowers.sort(function (a, b) {
        return countMatchingFeatures(rule, b)
            - countMatchingFeatures(rule, a);
    });

    const yesObjects = followers.slice(0, Math.min(2, howMany));
    const noObjects = nonFollowers.slice(0, howMany - yesObjects.length);
    const chosen = shuffle(yesObjects.concat(noObjects));

    const trials = [];

    for (const object of chosen) {
        const answer = followsRule(rule, object) ? 'yes' : 'no';
        let tag = answer === 'yes' ? 'follows' : 'random';

        if (answer === 'no' && countMatchingFeatures(rule, object) > 0) {
            tag = 'near_miss';
        }

        trials.push({
            kind: 'yesno',
            options: [object],
            optionTags: [tag],
            correctAnswer: answer,
            correctIndex: null,
            feedback: false
        });
    }

    return trials;
}

export { NUMBER_OF_OPTIONS };
