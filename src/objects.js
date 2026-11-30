// objects.js
// Every object in the game has a color, a shape, and a pattern.
// 4 colors x 4 shapes x 4 patterns = 64 possible objects.

export const COLORS = ['red', 'blue', 'green', 'yellow'];
export const SHAPES = ['circle', 'square', 'triangle', 'diamond'];
export const PATTERNS = ['solid', 'striped', 'dotted', 'outline'];

// The three feature dimensions, so other files can loop over them.
export const DIMENSIONS = ['color', 'shape', 'pattern'];

// All possible values for each dimension.
export const VALUES = {
  color: COLORS,
  shape: SHAPES,
  pattern: PATTERNS,
};

// Make a list of all 64 objects.
export function makeAllObjects() {
  const objects = [];
  for (const color of COLORS) {
    for (const shape of SHAPES) {
      for (const pattern of PATTERNS) {
        objects.push({ color: color, shape: shape, pattern: pattern });
      }
    }
  }
  return objects;
}

// A short name for an object, like "red-circle-striped".
export function objectName(object) {
  return object.color + '-' + object.shape + '-' + object.pattern;
}

// Check if two objects are the same.
export function sameObject(a, b) {
  return objectName(a) === objectName(b);
}

// Count how many features two objects have in common (0 to 3).
export function countSharedFeatures(a, b) {
  let count = 0;
  for (const dim of DIMENSIONS) {
    if (a[dim] === b[dim]) {
      count = count + 1;
    }
  }
  return count;
}

// ---- Unseen objects for the generalization tests ----
// We hide 16 objects during training so we can test people on objects they
// have never seen. To keep this fair, we want every color+shape, color+pattern,
// and shape+pattern combination to appear exactly once in the hidden set.
// Adding up the position of each feature in its list and keeping the objects
// where the total is divisible by 4 does exactly that.
export function isUnseenObject(object) {
  const colorNumber = COLORS.indexOf(object.color);
  const shapeNumber = SHAPES.indexOf(object.shape);
  const patternNumber = PATTERNS.indexOf(object.pattern);
  const total = colorNumber + shapeNumber + patternNumber;
  return total % 4 === 0;
}

// The 48 objects people can see during training.
export function getTrainingObjects() {
  return makeAllObjects().filter(function (object) {
    return !isUnseenObject(object);
  });
}

// The 16 objects saved for the generalization tests.
export function getUnseenObjects() {
  return makeAllObjects().filter(function (object) {
    return isUnseenObject(object);
  });
}
