
import { DIMENSIONS, objectName } from './objects.js';
import { makeNewRule, describeRule, ruleKind, ruleDimensions } from './rules.js';
import { makeChoiceTrial, makeCalibrationTrial, makeYesNoTrials, NUMBER_OF_OPTIONS } from './trials.js';
import { pickRandom, shuffle, makeBalancedPositions } from './helpers.js';

// number of trials for each rule
export const TRIALS_PER_RULE = 6;
export const YES_NO_PER_RULE = 4;
export const GROUPS = ['AND', 'OR', 'MIX', 'CONTROL'];

// four training groups
const OPERATOR_TRAINING = {
    AND: ['and', 'and', 'and', 'and'],
    OR: ['or', 'or', 'or', 'or'],
    MIX: ['and', 'or', 'and', 'or'],
    CONTROL: ['single', 'single', 'single', 'single']
};

// transfer rules use either familiar features or the left-out feature
const TRANSFER_RULES = [
    { kind: 'and', features: 'familiar' },
    { kind: 'or', features: 'familiar' },
    { kind: 'and', features: 'new' },
    { kind: 'or', features: 'new' }
];

const TRANSFER_ORDERS = [
    [0, 1, 3, 2],
    [1, 2, 0, 3],
    [2, 3, 1, 0],
    [3, 0, 2, 1]
];


// use different orders so each transfer condition
// appears equally often in each position across the four orders
function getTransferOrder() {
    const order = pickRandom(TRANSFER_ORDERS);

    return order.map(function (index) {
        return TRANSFER_RULES[index];
    });
}

const NUMBER_OF_NESTED_RULES = 2;

// instructions shown before each phase
export const PHASE_INFO = {
    calibration: {
        title: 'Part 1',
        text: 'You\'ll see two objects that belong to the same group. Choose which of the four objects you think also belongs. There\'s no feedback for this part, so just go with your best guess.'
    },
    single: {
        title: 'Part 2',
        text: 'Now, you\'ll try to figure out some hidden rules. For each rule, only one of the four objects is correct. You\'ll see the correct answer after each choice, so use the feedback to help you figure out the rule.'
    },
    operator: {
        title: 'Part 3',
        text: 'We\'ll continue with some new hidden rules. Just like before, choose the object you think follows the rule. You\'ll still get feedback after each choice.'
    },
    transfer: {
        title: 'Part 4',
        text: 'This is the last part! You\'ll learn some more hidden rules. After each set of questions, you\'ll also decide whether new objects follow the same rule. You won\'t get feedback for these questions, so just make your best guess!'
    }
};

// randomly assign a group unless one is specified in the link
export function chooseGroup() {
    const fromLink = new URLSearchParams(window.location.search).get('group');

    if (fromLink && GROUPS.includes(fromLink.toUpperCase())) {
        return fromLink.toUpperCase();
    }

    return pickRandom(GROUPS);
}

// add the trials for one hidden rule
function addRuleTrials(trials, rule, phase, ruleNumber, familiarity, includeYesNo) {
    const positions = makeBalancedPositions(TRIALS_PER_RULE, NUMBER_OF_OPTIONS);
    const usedNames = [];
    const correctSoFar = [];

    for (let t = 0; t < TRIALS_PER_RULE; t++) {
        const trial = makeChoiceTrial(rule, t, positions[t], usedNames);
        const correctObject = trial.options[trial.correctIndex];

        // show previously correct objects as examples
        trial.examples = correctSoFar.slice();

        // only add an example if not shown it before
        const name = objectName(correctObject);
        if (!usedNames.includes(name)) {
            correctSoFar.push(correctObject);
            usedNames.push(name);
        }

        trials.push(addRuleInfo(trial, rule, phase, ruleNumber, familiarity, t));
    }

    // test generalisation on unseen objects without feedback
    if (includeYesNo) {
        const yesNoTrials = makeYesNoTrials(rule, YES_NO_PER_RULE);
        for (let t = 0; t < yesNoTrials.length; t++) {
            const trial = yesNoTrials[t];
            trial.examples = correctSoFar.slice();
            trials.push(
                addRuleInfo(
                    trial, rule, phase, ruleNumber,
                    familiarity, TRIALS_PER_RULE + t
                )
            );
        }
    }
}

// save the rule information with each trial
function addRuleInfo(trial, rule, phase, ruleNumber, familiarity, trialInRule) {
    trial.phase = phase;
    trial.ruleNumber = ruleNumber;
    trial.trialInRule = trialInRule;
    trial.rule = rule;
    trial.ruleText = describeRule(rule);
    trial.ruleKind = ruleKind(rule);
    trial.ruleDims = ruleDimensions(rule);
    trial.featureFamiliarity = familiarity;

    return trial;
}

// build the full experiment for one participant
export function buildExperiment(group) {
    // leave out one random feature dimension during operator training
    const leftOutDim = pickRandom(DIMENSIONS);

    const familiarDims = DIMENSIONS.filter(function (dim) {
        return dim !== leftOutDim;
    });

    const usedRuleTexts = [];
    const trials = [];
    let ruleNumber = 0;

    // stage 1: pre-test
    // test all six ordered pairs of feature dimensions
    const pairs = [];

    for (const dim1 of DIMENSIONS) {
        for (const dim2 of DIMENSIONS) {
            if (dim1 !== dim2) {
                pairs.push([dim1, dim2]);
            }
        }
    }

    for (const pair of shuffle(pairs)) {
        const trial = makeCalibrationTrial(pair[0], pair[1]);

        trial.phase = 'calibration';
        trial.ruleNumber = null;
        trial.trialInRule = 0;
        trial.rule = null;
        trial.ruleText = '';
        trial.ruleKind = 'calibration';
        trial.ruleDims = pair;
        trial.featureFamiliarity = '';

        trials.push(trial);
    }


    // stage 2: everyone trained on ONE feature
    // all three dimensions are included
    for (const dim of shuffle(DIMENSIONS)) {
        ruleNumber++;

        const rule = makeNewRule('single', [dim], null, usedRuleTexts);

        addRuleTrials(trials, rule, 'single', ruleNumber, '', false);
    }


    // stage 3: train on ONE specific feature
    // each group only practises two of the three dimensions
    for (const kind of shuffle(OPERATOR_TRAINING[group])) {
        ruleNumber++;

        const rule = makeNewRule(kind, familiarDims, null, usedRuleTexts);

        addRuleTrials(trials, rule, 'operator', ruleNumber, 'familiar', false);
    }


    // STAGE 4: transfer and generalisation
    // compare familiar dimensions with the previously left-out dimension
    for (const plan of getTransferOrder()) {
        ruleNumber++;
        let rule;
        if (plan.features === 'familiar') {
            rule = makeNewRule(plan.kind, familiarDims, null, usedRuleTexts);
        } else {
            rule = makeNewRule(plan.kind, DIMENSIONS, leftOutDim, usedRuleTexts);
        }

        addRuleTrials(trials, rule, 'transfer', ruleNumber, plan.features, true);
    }


    // finish with two more complex rules
    for (let i = 0; i < NUMBER_OF_NESTED_RULES; i++) {
        ruleNumber++;
        const rule = makeNewRule('nested', DIMENSIONS, null, usedRuleTexts);
        addRuleTrials(trials, rule, 'transfer', ruleNumber, 'nested', true);
    }


    // number all the trials in order
    for (let i = 0; i < trials.length; i++) {
        trials[i].trialNumber = i;
    }

    return {
        group: group,
        leftOutDim: leftOutDim,
        familiarDims: familiarDims,
        trials: trials
    };
}
