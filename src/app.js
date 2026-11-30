// app.js
// The game itself: every screen the participant sees, in order.
//
//   welcome + consent -> how to play -> trials (with a short intro before each part) -> done

import { STUDY_TITLE, CONSENT_TEXT, CONSENT_CHECKBOX, GOOGLE_SHEET_URL } from './config.js';
import { buildExperiment, chooseGroup, PHASE_INFO } from './experiment.js';
import { drawObject } from './render.js';
import {
  makeParticipantId, saveProgress, loadProgress, archiveFinished, loadFinishedRows,
  makeRow, downloadCSV, sendRowToSheet, sendWaitingRows, waitUntilSent, rowsWaitingToSend,
} from './data.js';

const app = document.getElementById('app');

let state = null; // everything about the current session (saved after every answer)
let tabWasHidden = false; // did the person switch tabs during the current trial?

document.addEventListener('visibilitychange', function () {
  if (document.hidden) {
    tabWasHidden = true;
  }
});

// Only one keyboard handler at a time, so old screens don't react to key presses.
let currentKeyHandler = null;
function onKey(handler) {
    if (currentKeyHandler) {
    document.removeEventListener('keydown', currentKeyHandler);
  }
  currentKeyHandler = handler;
  if (handler) {
    document.addEventListener('keydown', handler);
  }
}

function showScreen(html) {
  onKey(null);
  app.innerHTML = html;
  window.scrollTo(0, 0);
}

// A simple screen with a title, some text, and one button.
function showMessage(title, bodyHtml, buttonText, whenClicked) {
  showScreen(`
    <div class="card narrow">
      <h1>${title}</h1>
      ${bodyHtml}
      <button class="primary" id="continue">${buttonText}</button>
    </div>`);
  document.getElementById('continue').onclick = whenClicked;
  onKey(function (event) {
    if (event.key === 'Enter') {
      whenClicked();
    }
  });
}

// ===================== start =====================

function showWelcome() {
  const saved = loadProgress();
  const canResume = saved !== null && saved.rows.length > 0;

  let resumeHtml = '';
  if (canResume) {
    resumeHtml = `<p class="note">You have an unfinished session (${saved.rows.length} of ${saved.trials.length} answers saved).</p>`;
  }

  showScreen(`
    <div class="card narrow">
      <h1>${STUDY_TITLE}</h1>
      ${CONSENT_TEXT}
      <h3>Consent</h3>
      ${resumeHtml}
      <label class="consent"><input type="checkbox" id="agree"> ${CONSENT_CHECKBOX}</label>
      <div class="row">
        ${canResume ? '<button class="primary" id="resume" disabled>Resume where I left off</button>' : ''}
        <button class="${canResume ? 'secondary' : 'primary'}" id="start" disabled>${canResume ? 'Start over' : 'Start'}</button>
      </div>
    </div>`);

  const agree = document.getElementById('agree');
  const startButton = document.getElementById('start');
  const resumeButton = document.getElementById('resume');

  // buttons only work after the box is checked
  agree.onchange = function () {
    startButton.disabled = !agree.checked;
    if (resumeButton) {
      resumeButton.disabled = !agree.checked;
    }
  };

  startButton.onclick = function () {
    const group = chooseGroup();
    const experiment = buildExperiment(group);
    state = {
      participantId: makeParticipantId(),
      group: group,
      leftOutDim: experiment.leftOutDim,
      familiarDims: experiment.familiarDims,
      trials: experiment.trials,
      rows: [],
      nextTrial: 0,
      timesResumed: 0,
      startedAt: new Date().toISOString(),
    };
    saveProgress(state);
    showHowToPlay();
  };

  if (resumeButton) {
    resumeButton.onclick = function () {
      state = saved;
      state.timesResumed = state.timesResumed + 1;
      saveProgress(state);
      runTrial(state.nextTrial, true);
    };
  }
}

function showHowToPlay() {
  const examples = [
    { color: 'red', shape: 'circle', pattern: 'solid' },
    { color: 'blue', shape: 'square', pattern: 'striped' },
    { color: 'green', shape: 'triangle', pattern: 'dotted' },
    { color: 'yellow', shape: 'diamond', pattern: 'outline' },
  ];
  let pictures = '';
  for (const object of examples) {
    pictures += drawObject(object, 64);
  }

  showMessage(
    'How to play',
    `<p>Objects differ in <b>color</b>, <b>shape</b>, and <b>pattern</b>:</p>
     <div class="demo">${pictures}</div>
     <p>The hidden rules are about these features. Click an object, or press keys
        <kbd>1</kbd>–<kbd>4</kbd>, to choose it. Try to be accurate, but don't overthink it.</p>
     <p>There are four parts and ${state.trials.length} questions in total.</p>`,
    'Begin',
    function () {
      runTrial(0, false);
    },
  );
}

// ===================== trials =====================

// Decide what to show for trial number i: maybe an intro screen first, then the trial.
function runTrial(i, justResumed) {
  if (i >= state.trials.length) {
    showFinished();
    return;
  }
  const trial = state.trials[i];
  const previous = i > 0 ? state.trials[i - 1] : null;

  function showTheTrial() {
    if (trial.kind === 'yesno') {
      showYesNoTrial(trial);
    } else {
      showChoiceTrial(trial);
    }
  }

  // start of a new part
  if (previous === null || previous.phase !== trial.phase || justResumed) {
    const info = PHASE_INFO[trial.phase];
    const title = justResumed ? 'Welcome back! ' + info.title : info.title;
    showMessage(title, `<p>${info.text}</p>`, 'Continue', showTheTrial);
    return;
  }
  // start of a new rule
  if (trial.kind === 'choice' && previous.ruleNumber !== trial.ruleNumber) {
    showMessage('New rule', '<p>A new hidden rule starts now. Forget the previous one.</p>', 'Continue', showTheTrial);
    return;
  }
  // switching from learning a rule to the yes/no questions
  if (trial.kind === 'yesno' && previous.kind !== 'yesno') {
    showMessage(
      'Test yourself',
      '<p>Now you will see objects you have never seen before. For each one, decide whether it follows <b>the rule you just learned</b>. No feedback this time.</p>',
      'Continue',
      showTheTrial,
    );
    return;
  }
  showTheTrial();
}

// The top of every trial screen: progress bar, part name, question number.
function trialHeader(trial) {
  const percent = Math.round((100 * trial.trialNumber) / state.trials.length);
  let roundText = '';
  if (trial.kind === 'choice') {
    roundText = 'Round ' + (trial.trialInRule + 1);
  }
  return `
    <header>
      <div class="progress"><div style="width:${percent}%"></div></div>
      <div class="meta">
        <span>${PHASE_INFO[trial.phase].title}</span>
        <span>${roundText}</span>
        <span>Question ${trial.trialNumber + 1} of ${state.trials.length}</span>
      </div>
    </header>`;
}

// The box at the top showing example objects.
function examplesBox(label, examples) {
  let pictures = '';
  for (const object of examples.slice(-7)) {
    pictures += '<div class="ex">' + drawObject(object, 56) + '</div>';
  }
  return `
    <section class="examples">
      <p class="label">${label}</p>
      <div class="ex-row">${pictures}</div>
    </section>`;
}

// Start timing once the objects are actually on screen.
function startTimer(callback) {
  tabWasHidden = document.hidden;
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      callback(performance.now());
    });
  });
}

// ---------- choice and calibration trials (pick 1 of 4) ----------

function showChoiceTrial(trial) {
  let label = 'Objects that followed this rule in earlier rounds:';
  let question = 'Which object follows the rule?';
  if (trial.kind === 'calibration') {
    label = 'These belong to a hidden group:';
    question = 'Which of these also belongs to the group?';
  } else if (trial.examples.length === 0) {
    label = 'New rule: no examples yet. Make your best guess!';
  }

  let buttons = '';
  for (let j = 0; j < trial.options.length; j++) {
    buttons += `<button class="option" data-index="${j}">${drawObject(trial.options[j], 96)}<span class="key">${j + 1}</span></button>`;
  }

  showScreen(`
    <div class="trial">
      ${trialHeader(trial)}
      ${examplesBox(label, trial.examples)}
      <p class="prompt">${question}</p>
      <div class="options">${buttons}</div>
      <div class="feedback" id="feedback"></div>
    </div>`);

  const optionButtons = document.querySelectorAll('.option');
  let startTime = null;
  let answered = false;
  startTimer(function (time) {
    startTime = time;
  });

  function choose(j) {
    if (answered || startTime === null) {
      return;
    }
    answered = true;
    const reactionTime = performance.now() - startTime;
    for (const button of optionButtons) {
      button.disabled = true;
    }
    optionButtons[j].classList.add('chosen');
    recordAnswer(trial, j, reactionTime);

    if (trial.feedback) {
      showFeedback(trial, j);
    } else {
      showRecordedThenContinue(trial);
    }
  }

  for (const button of optionButtons) {
    button.onclick = function () {
      choose(Number(button.dataset.index));
    };
  }
  onKey(function (event) {
    const number = Number(event.key);
    if (number >= 1 && number <= trial.options.length) {
      choose(number - 1);
    }
  });
}

function showFeedback(trial, chosenIndex) {
  const optionButtons = document.querySelectorAll('.option');
  optionButtons[trial.correctIndex].classList.add('correct');

  let message;
  if (chosenIndex === trial.correctIndex) {
    message = '<span class="good">✓ Correct!</span>';
  } else {
    optionButtons[chosenIndex].classList.add('wrong');
    message = '<span class="bad">✗ Not quite.</span> The highlighted object follows the rule.';
  }

  document.getElementById('feedback').innerHTML = `<p>${message}</p><button class="primary" id="next">Next</button>`;
  const nextButton = document.getElementById('next');
  nextButton.focus();

  let moved = false;
  function goNext() {
    if (!moved) {
      moved = true;
      runTrial(trial.trialNumber + 1, false);
    }
  }
  nextButton.onclick = goNext;
  // short delay so holding a key down doesn't skip the feedback
  setTimeout(function () {
    onKey(function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        goNext();
      }
    });
  }, 300);
}

// No feedback: say "recorded" and move on automatically.
function showRecordedThenContinue(trial) {
  document.getElementById('feedback').innerHTML = '<p class="neutral">Answer recorded.</p>';
  setTimeout(function () {
    runTrial(trial.trialNumber + 1, false);
  }, 500);
}

// ---------- yes/no trials on unseen objects ----------

function showYesNoTrial(trial) {
  showScreen(`
    <div class="trial">
      ${trialHeader(trial)}
      ${examplesBox('Objects that followed the rule you just learned:', trial.examples)}
      <p class="prompt">Does this new object follow the same rule?</p>
      <div class="single-object">${drawObject(trial.options[0], 120)}</div>
      <div class="yes-no">
        <button class="option answer" data-answer="yes">Yes <span class="key">Y</span></button>
        <button class="option answer" data-answer="no">No <span class="key">N</span></button>
      </div>
      <div class="feedback" id="feedback"></div>
    </div>`);

  const answerButtons = document.querySelectorAll('.answer');
  let startTime = null;
  let answered = false;
  startTimer(function (time) {
    startTime = time;
  });

  function answer(yesOrNo) {
    if (answered || startTime === null) {
      return;
    }
    answered = true;
    const reactionTime = performance.now() - startTime;
    for (const button of answerButtons) {
      button.disabled = true;
      if (button.dataset.answer === yesOrNo) {
        button.classList.add('chosen');
      }
    }
    recordAnswer(trial, yesOrNo, reactionTime);
    showRecordedThenContinue(trial);
  }

  for (const button of answerButtons) {
    button.onclick = function () {
      answer(button.dataset.answer);
    };
  }
  onKey(function (event) {
    if (event.key === 'y' || event.key === 'Y') {
      answer('yes');
    }
    if (event.key === 'n' || event.key === 'N') {
      answer('no');
    }
  });
}

// Save the answer in the browser and send it to the Google Sheet.
function recordAnswer(trial, response, reactionTime) {
  const row = makeRow(state, trial, response, reactionTime, tabWasHidden);
  state.rows.push(row);
  state.nextTrial = trial.trialNumber + 1;
  saveProgress(state);
  sendRowToSheet(row);
}

// ===================== end =====================

async function showFinished() {
  let numberCorrect = 0;
  let numberScored = 0;
  for (const row of state.rows) {
    if (row.correct !== '') {
      numberScored = numberScored + 1;
      numberCorrect = numberCorrect + row.correct;
    }
  }
  const finishedState = state;
  archiveFinished(state);

  const usingSheet = GOOGLE_SHEET_URL !== '';
  showScreen(`
    <div class="card narrow">
      <h1>All done. Thank you!</h1>
      <p>You got ${numberCorrect} out of ${numberScored} right.</p>
      <p id="status">${usingSheet ? 'Saving your answers… please keep this page open for a moment.' : 'Please download your data and send it to the researcher:'}</p>
      <div class="row" id="download-area" ${usingSheet ? 'hidden' : ''}>
        <button class="primary" id="download">Download data (CSV)</button>
      </div>
      <p class="note">Your anonymous ID: <code>${finishedState.participantId}</code></p>
    </div>`);

  document.getElementById('download').onclick = function () {
    downloadCSV('thinkagain_' + finishedState.participantId + '.csv', finishedState.rows);
  };

  if (usingSheet) {
    const allSent = await waitUntilSent();
    if (allSent) {
      document.getElementById('status').textContent = 'Your answers have been saved. You can close this page.';
    } else {
      document.getElementById('status').textContent = "We couldn't reach the server. Please download your data and send it to the researcher:";
      document.getElementById('download-area').hidden = false;
    }
  }
}

// ===================== researcher page (?admin) =====================
// Lets you download everything finished on this computer (useful for in-person pilots).

function showAdmin() {
  const rows = loadFinishedRows();
  const people = [];
  for (const row of rows) {
    if (!people.includes(row.participant_id)) {
      people.push(row.participant_id);
    }
  }
  showMessage(
    'Researcher page',
    `<p>Finished sessions on this computer: <b>${people.length}</b> (${rows.length} rows).</p>
     <p class="note">Google Sheet: ${GOOGLE_SHEET_URL ? 'connected' : 'not set up (testing mode)'}.
        Rows waiting to send: ${rowsWaitingToSend()}.</p>`,
    'Download all (CSV)',
    function () {
      downloadCSV('thinkagain_all.csv', rows);
    },
  );
}

// ===================== go =====================

sendWaitingRows(); // send anything left over from an earlier visit

if (new URLSearchParams(window.location.search).has('admin')) {
  showAdmin();
} else {
  showWelcome();
}
