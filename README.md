# Prior: Learning to Learn

An interactive cognitive science experiment studying how prior knowledge shapes rule learning and generalisation.

**[Play Prior](https://bridget26h.github.io/learning-to-learn/)**

## About

Prior is a browser-based rule-learning game where participants infer hidden concepts involving objects that vary in colour, shape, and pattern. Participants use examples and feedback to learn new rules and apply them to unfamiliar objects.

The game consists of four stages:

1. **Calibration:** Make initial judgements about which objects belong to the same category.
2. **Single-feature learning:** Identify rules based on individual object features.
3. **Operator learning:** Learn more complex rules using trial-by-trial feedback.
4. **Transfer and generalisation:** Learn new rules and apply them to unfamiliar objects.

The rules and stimuli are randomised across sessions. The overall game structure is consistent.

## Running locally

From the project directory:

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000/` in your browser.

## Tests

```bash
npm test
```

## Project structure

- `src/`: Experiment logic, interface, and response handling
- `tests/`: Experiment generation tests
- `database/`: Database schema
- `index.html` and `style.css`: Participant-facing interface

## Research

Computational models, statistical analyses, and other research materials are maintained separately from the public game.
