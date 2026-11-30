import { STUDY_TITLE, CONSENT_TEXT, CONSENT_CHECKBOX } from './config.js';
import { buildExperiment, chooseGroup, PHASE_INFO } from './experiment.js';
import { drawObject } from './render.js';

import {
    makeParticipantId, saveProgress, loadProgress, archiveFinished,
    loadFinishedRows, makeRow, downloadCSV, sendCompletedSession,
    sendWaitingRows, waitUntilSent, rowsWaitingToSend
} from './data.js';

const app = document.getElementById('app');

let state = null;
let tabWasHidden = false;
let currentKeyHandler = null;
let recordedTimeout = null;

const FINISHED_KEY = 'prior_finished_session';

// remember the screen so refreshing returns to the same place
function rememberView(view) {
    if (!state) {
        return;
    }

    state.currentView = view;
    saveProgress(state);
}


// check if the participant switches tabs during a question
document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
        tabWasHidden = true;
    }
});

// remove the old keyboard controls when moving to a new screen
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

    // can leave without losing progress
    if (state && state.rows.length < state.trials.length) {
        let container = app.querySelector('.trial');
        // also show Save & exit on later introduction screens
        if (!container && state.currentView?.type === 'intro') {
            const trial = state.trials[state.currentView.trialNumber];

            if (trial && trial.phase !== 'calibration') {
                container = app.querySelector('.card');
            }
        }

        if (container) {
            const button = document.createElement('button');
            button.className = 'secondary';
            button.textContent = 'Save & exit';

            button.onclick = function () {
                if (recordedTimeout !== null) {
                    clearTimeout(recordedTimeout);
                    recordedTimeout = null;
                }

                state.paused = true;
                saveProgress(state);

                state = null;
                showWelcome();
            };

            const header = container.querySelector('header');
            if (header) {
                // question screen: smaller button at top right
                button.style.padding = '9px 11px';
                button.style.fontSize = '13px';
                button.style.width = 'auto';
                button.style.display = 'block';
                button.style.marginLeft = 'auto';
                button.style.marginBottom = '6px';
                button.style.transform = 'translateY(-8px)';
                header.prepend(button);
            }
            else {
                // new stage screen
                const continueButton = container.querySelector('#continue');

                if (continueButton) {
                    const buttonRow = document.createElement('div');
                    buttonRow.style.display = 'flex';
                    buttonRow.style.justifyContent = 'space-between';
                    buttonRow.style.alignItems = 'center';
                    buttonRow.style.gap = '16px';
                    buttonRow.style.marginTop = '24px';
                    buttonRow.style.marginBottom = '12px';

                    continueButton.parentNode.insertBefore(buttonRow, continueButton);
                    buttonRow.appendChild(continueButton);
                    buttonRow.appendChild(button);
                }
            }
        }
    }
}

// show a page with a title, message and continue button
function showMessage(title, bodyHtml, buttonText, whenClicked) {
    showScreen(`
        <div class="card narrow">
            <h1>${title}</h1>
            ${bodyHtml}
            <button class="primary" id="continue">${buttonText}</button>
        </div>
    `);

    document.getElementById('continue').onclick = whenClicked;

    onKey(function (event) {
        if (event.key === 'Enter') {
            whenClicked();
        }
    });
}

// welcome page and consent
function showWelcome() {
    const saved = loadProgress();
    const canResume = saved !== null
        && saved.rows.length > 0
        && saved.rows.length < saved.trials.length;

    let resumeHtml = '';

    if (canResume) {
        resumeHtml = `
            <p class="note">
                You have an unfinished session
                (${saved.rows.length} of ${saved.trials.length} answers saved).
            </p>
        `;
    }

    showScreen(`
        <div class="card narrow">
            <h1>${STUDY_TITLE}</h1>
            ${CONSENT_TEXT}

            <h3>Consent</h3>
            ${resumeHtml}

            <label class="consent">
                <input type="checkbox" id="agree">
                ${CONSENT_CHECKBOX}
            </label>

            <div class="row">
                ${canResume ? '<button class="primary" id="resume" disabled>Resume where I left off</button>' : ''}
                <button class="${canResume ? 'secondary' : 'primary'}" id="start" disabled>
                    ${canResume ? 'Start over' : 'Start'}
                </button>
            </div>
        </div>
    `);

    const agree = document.getElementById('agree');
    const startButton = document.getElementById('start');
    const resumeButton = document.getElementById('resume');

    // only allow participants to start after agreeing
    agree.onchange = function () {
        startButton.disabled = !agree.checked;

        if (resumeButton) {
            resumeButton.disabled = !agree.checked;
        }
    };

    startButton.onclick = function () {
        if (canResume) {
            const confirmed = window.confirm(
                'Are you sure you want to start over? ' +
                'Your current progress will be abandoned.'
            );

            if (!confirmed) {
                return;
            }
        }

        // new session won't reopen an old results page
        localStorage.removeItem(FINISHED_KEY);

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
            startedAt: new Date().toISOString()
        };

        saveProgress(state);
        showHowToPlay();
    };

    if (resumeButton) {
        resumeButton.onclick = function () {
            state = saved;
            state.paused = false;
            state.timesResumed++;

            saveProgress(state);
            restoreSession(saved);
        };
    }
}


// explain the objects and how to answer
function showHowToPlay() {
    rememberView({ type: 'howto' });
    const examples = [
        { color: 'red', shape: 'circle', pattern: 'solid' },
        { color: 'blue', shape: 'square', pattern: 'striped' },
        { color: 'green', shape: 'triangle', pattern: 'dotted' },
        { color: 'yellow', shape: 'diamond', pattern: 'outline' }
    ];

    let pictures = '';

    for (const object of examples) {
        pictures += drawObject(object, 64);
    }

    showMessage(
        'How to play',
        `
            <p>Objects differ in <b>colour</b>, <b>shape</b> and <b>pattern</b>:</p>

            <div class="demo">${pictures}</div>

            <p>
                The hidden rules are based on these features.
                Click an object or press keys <kbd>1</kbd>–<kbd>4</kbd> to choose it.
                Try to be accurate, but don't overthink it.
            </p>

            <p>There are four parts and ${state.trials.length} questions.</p>
        `,
        'Begin',
        function () {
            runTrial(0, false);
        }
    );
}


// move through the experiment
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

    // only show instructions when a new part starts
    if (previous === null || previous.phase !== trial.phase) {
        rememberView({ type: 'intro', trialNumber: i });
        const info = PHASE_INFO[trial.phase];
        showMessage(info.title, `<p>${info.text}</p>`, 'Continue', showTheTrial);
        return;
    }

    // let the participant know when a new rule starts
    if (!justResumed && trial.kind === 'choice' && previous.ruleNumber !== trial.ruleNumber) {
        rememberView({ type: 'intro', trialNumber: i });
        showMessage(
            'New Rule',
            '<p>A new hidden rule starts now. The previous rule no longer applies.</p>',
            'Continue',
            showTheTrial
        );
        return;
    }

    // introduce the generalisation questions
    if (!justResumed && trial.kind === 'yesno' && previous.kind !== 'yesno') {
        rememberView({ type: 'intro', trialNumber: i });
        showMessage(
            'Let\'s Test It!',
            `
                <p>
                    Now you'll see some new objects.
                    For each one, decide whether it follows
                    <b>the rule you just learnt</b>.
                    You won't get feedback for these questions,
                    so make your best guess!
                </p>
            `,
            'Continue',
            showTheTrial
        );
        return;
    }

    showTheTrial();
}


// show progress and the current part
function trialHeader(trial) {
    const percent = Math.round(
        100 * trial.trialNumber / state.trials.length
    );

    return `
        <header>
            <div class="progress">
                <div style="width:${percent}%"></div>
            </div>

            <div class="meta">
                <span>${PHASE_INFO[trial.phase].title}</span>
            </div>
        </header>
    `;
}


// display examples from earlier rounds
function examplesBox(label, examples) {
    let pictures = '';

    for (const object of examples.slice(-7)) {
        pictures += '<div class="ex">' + drawObject(object, 56) + '</div>';
    }

    return `
        <section class="examples">
            <p class="label">${label}</p>
            <div class="ex-row">${pictures}</div>
        </section>
    `;
}


// start timing once the question is displayed
function startTimer(callback) {
    tabWasHidden = document.hidden;
    callback(performance.now());
}

// four-choice questions, including calibration
function showChoiceTrial(trial) {
    rememberView({
        type: 'choice',
        trialNumber: trial.trialNumber
    });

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
        buttons += `
            <button class="option" data-index="${j}">
                ${drawObject(trial.options[j], 96)}
                <span class="key">${j + 1}</span>
            </button>
        `;
    }

    showScreen(`
        <div class="trial">
            ${trialHeader(trial)}
            ${examplesBox(label, trial.kind === 'calibration' ? trial.examples : (trial.examples || []))}

            <p class="prompt">${question}</p>

            <div class="options">${buttons}</div>
            <div class="feedback" id="feedback"></div>
        </div>
    `);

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

        state.currentView = {
            type: trial.feedback ? 'feedback' : 'recorded',
            trialNumber: trial.trialNumber,
            chosenIndex: j
        };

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


// show the correct answer after a choice
function showFeedback(trial, chosenIndex) {
    rememberView({
        type: 'feedback',
        trialNumber: trial.trialNumber,
        chosenIndex: chosenIndex
    });
    const optionButtons = document.querySelectorAll('.option');

    optionButtons[trial.correctIndex].classList.add('correct');

    let message;

    if (chosenIndex === trial.correctIndex) {
        message = '<span class="good">✓ Correct!</span>';
    } else {
        optionButtons[chosenIndex].classList.add('wrong');
        message = '<span class="bad">✗ Not quite.</span> The highlighted object follows the rule.';
    }

    document.getElementById('feedback').innerHTML = `
        <p>${message}</p>
        <button class="primary" id="next">Next</button>
    `;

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

    // Enter moves to the next question
    onKey(function (event) {
        if (event.repeat) {
            return;
        }

        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            goNext();
        }
    });
}


// move on without showing whether the answer was correct
function showRecordedThenContinue(trial) {
    rememberView({
        type: 'recorded',
        trialNumber: trial.trialNumber
    });
    document.getElementById('feedback').innerHTML =
        '<p class="neutral">Answer recorded.</p>';

    recordedTimeout = setTimeout(function () {
        recordedTimeout = null;
        runTrial(trial.trialNumber + 1, false);
    }, 500);
}


// yes/no questions for unseen objects
function showYesNoTrial(trial) {
    rememberView({
        type: 'yesno',
        trialNumber: trial.trialNumber
    });
    showScreen(`
        <div class="trial">
            ${trialHeader(trial)}
            ${examplesBox('Objects that followed the rule you just learnt:', trial.examples)}

            <p class="prompt">Does this new object follow the same rule?</p>

            <div class="single-object">
                ${drawObject(trial.options[0], 120)}
            </div>

            <div class="yes-no">
                <button class="option answer" data-answer="yes">
                    Yes <span class="key">Y</span>
                </button>

                <button class="option answer" data-answer="no">
                    No <span class="key">N</span>
                </button>
            </div>

            <div class="feedback" id="feedback"></div>
        </div>
    `);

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
        state.currentView = {
            type: 'recorded',
            trialNumber: trial.trialNumber
        };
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

// save the answer and update progress
function recordAnswer(trial, response, reactionTime) {
    const row = makeRow(state, trial, response, reactionTime, tabWasHidden);

    state.rows.push(row);
    state.nextTrial = trial.trialNumber + 1;

    saveProgress(state);
}


// restore the screen shown before the page was refreshed
function restoreSession(saved) {
    state = saved;
    const view = state.currentView;

    if (!view) {
        runTrial(state.nextTrial, true);
        return;
    }
    if (view.type === 'howto') {
        showHowToPlay();
        return;
    }
    if (view.type === 'intro') {
        runTrial(view.trialNumber, false);
        return;
    }

    const trial = state.trials[view.trialNumber];

    if (!trial) {
        runTrial(state.nextTrial, true);
        return;
    }

    if (view.type === 'feedback') {
        showChoiceTrial(trial);

        document.querySelectorAll('.option').forEach(function (button) {
            button.disabled = true;
        });

        document.querySelectorAll('.option')[view.chosenIndex]
            .classList.add('chosen');

        showFeedback(trial, view.chosenIndex);
        return;
    }

    if (view.type === 'recorded') {
        if (trial.kind === 'yesno') {
            showYesNoTrial(trial);
        } else {
            showChoiceTrial(trial);
        }

        document.querySelectorAll('.option').forEach(function (button) {
            button.disabled = true;
        });

        showRecordedThenContinue(trial);
        return;
    }

    if (view.type === 'yesno') {
        showYesNoTrial(trial);
    } else {
        showChoiceTrial(trial);
    }
}

// completion screen
async function showFinished(fromRefresh = false) {
    const finishedState = state;

    // calculate accuracy for the different parts
    function getScore(rows) {
        const scored = rows.filter(function (row) {
            return row.correct === 0 || row.correct === 1;
        });

        if (scored.length === 0) {
            return null;
        }

        const correct = scored.filter(function (row) {
            return row.correct === 1;
        }).length;

        return Math.round(100 * correct / scored.length);
    }

    const rows = state.rows;
    const overall = getScore(rows);

    const part2 = getScore(rows.filter(row => row.phase === 'single'));
    const part3 = getScore(rows.filter(row => row.phase === 'operator'));
    const learning = getScore(rows.filter(row =>
        row.phase === 'transfer' && row.trial_kind === 'choice'
    ));
    const generalisation = getScore(rows.filter(row =>
        row.phase === 'transfer' && row.trial_kind === 'yesno'
    ));

    // make a small results summary
    function scoreLine(label, score) {
        if (score === null) {
            return '';
        }

        return `
            <div class="result-line">
                <span>${label}</span>
                <strong>${score}%</strong>
            </div>
        `;
    }

        if (!fromRefresh) {
            // Only completed experiments can be uploaded.
            if (state.rows.length !== state.trials.length) {
                throw new Error('Cannot upload an incomplete session.');
            }

            localStorage.setItem(FINISHED_KEY, JSON.stringify(state));
            archiveFinished(state);
            sendCompletedSession(state.rows);
        }

        // Show a small activity while answers are uploading.
        showScreen(`
            <div class="card narrow" style="text-align: center;">
                <h1>One last thing!</h1>

                <p>
                    Your answers are being saved.<br>
                    Tap the shapes while we prepare your results!
                </p>

                <div id="shape-game"
                    style="display: grid; grid-template-columns: 1fr 1fr;
                            gap: 12px; max-width: 260px; margin: 24px auto;">
                    <button class="secondary shape-tap" style="height: 110px;">
                        ${drawObject({ color: 'red', shape: 'circle', pattern: 'solid' }, 85)}
                    </button>
                    <button class="secondary shape-tap" style="height: 110px;">
                        ${drawObject({ color: 'blue', shape: 'square', pattern: 'striped' }, 85)}
                    </button>
                    <button class="secondary shape-tap" style="height: 110px;">
                        ${drawObject({ color: 'green', shape: 'triangle', pattern: 'dotted' }, 85)}
                    </button>
                    <button class="secondary shape-tap" style="height: 110px;">
                        ${drawObject({ color: 'yellow', shape: 'diamond', pattern: 'outline' }, 85)}
                    </button>
                </div>

                <div style="display: flex; justify-content: center; gap: 28px; margin: 12px 0;">
                <div>
                    <p class="note" style="font-size: 14px; margin-bottom: 4px;">
                        This round
                    </p>
                    <div id="tap-count" style="font-size: 26px; font-weight: 600;">0</div>
                </div>
                <div>
                    <p class="note" style="font-size: 14px; margin-bottom: 4px;">
                        Personal best
                    </p>
                    <div id="tap-best" style="font-size: 26px; font-weight: 600;">0</div>
                </div>
            </div>

                <p class="note">
                    Saving your answers... Please keep this page open.
                </p>
            </div>
        `);

        let taps = 0;
        let best = Number(localStorage.getItem('prior_tap_best')) || 0;
        document.getElementById('tap-best').textContent = best;

        const shapes = [
            { color: 'red', shape: 'circle', pattern: 'solid' },
            { color: 'blue', shape: 'square', pattern: 'striped' },
            { color: 'green', shape: 'triangle', pattern: 'dotted' },
            { color: 'yellow', shape: 'diamond', pattern: 'outline' }
        ];

        document.querySelectorAll('.shape-tap').forEach(function (button) {
            button.onclick = function () {
                taps++;
                if (taps > best) {
                    best = taps;
                    localStorage.setItem('prior_tap_best', String(best));
                    document.getElementById('tap-best').textContent = best;
                }
                document.getElementById('tap-count').textContent = taps;

                const shuffled = [...shapes].sort(() => Math.random() - 0.5);

                document.querySelectorAll('.shape-tap').forEach(function (b, i) {
                    b.innerHTML = drawObject(shuffled[i], 85);
                });
            };
        });

        const saved = await waitUntilSent();

        if (!saved) {
            // Keep the results hidden if uploading fails.
            showScreen(`
                <div class="card narrow">
                    <h1>Still saving your answers</h1>
                    <p class="note">
                        Some answers have not reached the database yet.
                        Please keep this page open and try again.
                    </p>

                    <button class="primary" id="retry">
                        Try again
                    </button>

                    <button class="secondary" id="download">
                        Download a backup
                    </button>
                </div>
            `);

            document.getElementById('retry').onclick = function () {
                sendWaitingRows();
                showFinished(true);
            };

            document.getElementById('download').onclick = function () {
                downloadCSV(
                    'thinkagain_' + finishedState.participantId + '.csv',
                    finishedState.rows
                );
            };

            return;
        }

        // Only show the final results after all uploads succeed.
        showScreen(`
            <div class="card narrow">
                <h1>You've finished!</h1>
                <h2>${overall === null ? 'No scored answers' : overall + '% correct'}</h2>
                <p class="note">Your overall accuracy</p>

                <h3>Your results</h3>
                ${scoreLine('Part 2:', part2)}
                ${scoreLine('Part 3:', part3)}
                ${scoreLine('Part 4 (Learning):', learning)}
                ${scoreLine('Part 4 (Generalising):', generalisation)}

                <p class="note" style="margin-top: 20px;">
                    Part 1 was not scored because there were no right or wrong answers.
                </p>

                <p class="note">
                    Your answers have been saved successfully.
                </p>

                <div class="row">
                    <button class="secondary" id="restart">
                        Start a new session
                    </button>
                </div>
            </div>
        `);

        document.getElementById('restart').onclick = function () {
            localStorage.removeItem(FINISHED_KEY);
            state = null;
            showWelcome();
        };
    }


// page for downloading completed sessions on this browser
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
        `
            <p>
                Finished sessions on this computer:
                <b>${people.length}</b> (${rows.length} rows).
            </p>

            <p class="note">
                Database: Supabase.
                Rows waiting to send: ${rowsWaitingToSend()}.
            </p>
        `,
        'Download all (CSV)',
        function () {
            downloadCSV('thinkagain_all.csv', rows);
        }
    );
}

// check for any unsent answers from an earlier visit
sendWaitingRows();

if (new URLSearchParams(window.location.search).has('admin')) {
    showAdmin();
} else {
    const finished = localStorage.getItem(FINISHED_KEY);
    const saved = loadProgress();

    if (finished) {
        state = JSON.parse(finished);
        showFinished(true);
    } else if (
        saved &&
        saved.rows.length > 0 &&
        saved.rows.length < saved.trials.length &&
        !saved.paused
    ) {
        restoreSession(saved);
    } else {
        showWelcome();
    }
}
