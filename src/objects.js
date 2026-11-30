export const COLORS = ['red', 'blue', 'green', 'yellow'];
export const SHAPES = ['circle', 'square', 'triangle', 'diamond'];
export const PATTERNS = ['solid', 'striped', 'dotted', 'outline'];
export const DIMENSIONS = ['color', 'shape', 'pattern'];
export const VALUES = {
  color: COLORS,
  shape: SHAPES,
  pattern: PATTERNS
};


// generate all 64 possible objects
export function makeAllObjects() {
  const objects = [];

  for (const color of COLORS) {
    for (const shape of SHAPES) {
      for (const pattern of PATTERNS) {
        objects.push({
          color: color,
          shape: shape,
          pattern: pattern
        });
      }
    }
  }

  return objects;
}


// give each object a name so we can compare them
export function objectName(object) {
  return object.color + '-' + object.shape + '-' + object.pattern;
}
export function sameObject(a, b) {
  return objectName(a) === objectName(b);
}


// count how many features two objects share
export function countSharedFeatures(a, b) {
  let count = 0;
  for (const dim of DIMENSIONS) {
    if (a[dim] === b[dim]) {
      count++;
    }
  }

  return count;
}


// save 16 objects for the generalization phase
// using the indices keeps the held-out objects balanced across features
export function isUnseenObject(object) {
  const colorNumber = COLORS.indexOf(object.color);
  const shapeNumber = SHAPES.indexOf(object.shape);
  const patternNumber = PATTERNS.indexOf(object.pattern);

  const total = colorNumber + shapeNumber + patternNumber;

  return total % 4 === 0;
}


// objects used during training
export function getTrainingObjects() {
  return makeAllObjects().filter(function (object) {
    return !isUnseenObject(object);
  });
}


// objects used during generalisation
export function getUnseenObjects() {
  return makeAllObjects().filter(function (object) {
    return isUnseenObject(object);
  });
}
