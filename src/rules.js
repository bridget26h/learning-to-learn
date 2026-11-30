import { DIMENSIONS, VALUES } from './objects.js';
import { pickRandom, shuffle } from './helpers.js';

// check if an object follows the given rule
export function followsRule(rule, object) {
  if (rule.type === 'feature') {
    return object[rule.dim] === rule.value;
  }

  if (rule.type === 'and') {
    for (const part of rule.parts) {
      if (!followsRule(part, object)) {
        return false;
      }
    }
    return true;
  }

  if (rule.type === 'or') {
    for (const part of rule.parts) {
      if (followsRule(part, object)) {
        return true;
      }
    }
    return false;
  }
}


// turn a rule into text
export function describeRule(rule, isInside) {
  if (rule.type === 'feature') {
    return rule.value;
  }

  const word = rule.type === 'and' ? ' AND ' : ' OR ';
  const partTexts = [];

  for (const part of rule.parts) {
    partTexts.push(describeRule(part, true));
  }

  const text = partTexts.join(word);

  if (isInside) {
    return '(' + text + ')';
  }

  return text;
}


// check whether a rule is single, AND, OR, or nested
export function ruleKind(rule) {
  if (rule.type === 'feature') {
    return 'single';
  }

  for (const part of rule.parts) {
    if (part.type !== 'feature') {
      return 'nested';
    }
  }

  return rule.type;
}


// get all the features used in a rule
export function ruleFeatures(rule) {
  if (rule.type === 'feature') {
    return [rule];
  }

  let features = [];

  for (const part of rule.parts) {
    features = features.concat(ruleFeatures(part));
  }

  return features;
}


// get the dimensions used in a rule
export function ruleDimensions(rule) {
  const dims = [];

  for (const feature of ruleFeatures(rule)) {
    if (!dims.includes(feature.dim)) {
      dims.push(feature.dim);
    }
  }

  return dims;
}


// generate a random feature rule
function randomFeature(dim) {
  return {
    type: 'feature',
    dim: dim,
    value: pickRandom(VALUES[dim])
  };
}


// generate a random rule using the allowed dimensions
function makeRandomRule(kind, allowedDims, mustUseDim) {
  if (kind === 'single') {
    const dim = mustUseDim ? mustUseDim : pickRandom(allowedDims);
    return randomFeature(dim);
  }

  if (kind === 'and' || kind === 'or') {
    let twoDims;

    if (mustUseDim) {
      const others = allowedDims.filter(function (dim) {
        return dim !== mustUseDim;
      });

      twoDims = [mustUseDim, pickRandom(others)];
    } else {
      twoDims = shuffle(allowedDims).slice(0, 2);
    }

    return {
      type: kind,
      parts: [
        randomFeature(twoDims[0]),
        randomFeature(twoDims[1])
      ]
    };
  }

  if (kind === 'nested') {
    // combine AND and OR using all three dimensions
    const dims = shuffle(DIMENSIONS);

    const andPart = {
      type: 'and',
      parts: [
        randomFeature(dims[0]),
        randomFeature(dims[1])
      ]
    };

    return {
      type: 'or',
      parts: [andPart, randomFeature(dims[2])]
    };
  }
}


 // give equivalent rules the same identifier
function ruleKey(rule) {
    if (rule.type === 'feature') {
        return rule.dim + ':' + rule.value;
    }

    const parts = rule.parts.map(function (part) {
        return ruleKey(part);
    }).sort();

    return rule.type + '(' + parts.join(',') + ')';
}

// avoid repeating logically equivalent rules
export function makeNewRule(kind, allowedDims, mustUseDim, usedRuleTexts) {
    for (let attempt = 0; attempt < 200; attempt++) {
        const rule = makeRandomRule(kind, allowedDims, mustUseDim);
        const key = ruleKey(rule);

        if (!usedRuleTexts.includes(key)) {
            usedRuleTexts.push(key);
            return rule;
        }
    }

    throw new Error('Could not make a new ' + kind + ' rule');
}
