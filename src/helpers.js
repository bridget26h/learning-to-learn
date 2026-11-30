export function randomInt(n) {
  return Math.floor(Math.random() * n);
}

// pick a random item from a list
export function pickRandom(list) {
  return list[randomInt(list.length)];
}

// shuffle a list without changing the original
export function shuffle(list) {
  const copy = list.slice();

  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);

    const temp = copy[i];
    copy[i] = copy[j];
    copy[j] = temp;
  }

  return copy;
}

// spread the correct answers across the different positions
export function makeBalancedPositions(numberOfTrials, numberOfOptions) {
  let positions = [];

  while (positions.length < numberOfTrials) {
    const block = [];
    for (let i = 0; i < numberOfOptions; i++) {
      block.push(i);
    }
    positions = positions.concat(shuffle(block));
  }

  return shuffle(positions.slice(0, numberOfTrials));
}
