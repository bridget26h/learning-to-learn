import { GOOGLE_SHEET_URL } from './config.js';

const PROGRESS_KEY = 'thinkagain-progress';
const FINISHED_KEY = 'thinkagain-finished';
const OUTBOX_KEY = 'thinkagain-outbox';

// columns saved for each response
export const COLUMNS = [
    'participant_id', 'group', 'left_out_dim', 'trial_number',
    'phase', 'rule_number', 'trial_in_rule', 'trial_kind',
    'rule', 'rule_json', 'rule_kind', 'rule_dims',
    'feature_familiarity', 'examples', 'options', 'option_tags',
    'correct_index', 'correct_answer', 'response', 'response_object',
    'response_tag', 'correct', 'rt_ms', 'feedback_shown',
    'tab_hidden', 'resumed', 'timestamp'
];

// generate a participant ID
export function makeParticipantId() {
    const fromLink = new URLSearchParams(window.location.search).get('PROLIFIC_PID');

    if (fromLink) {
        return fromLink;
    }

    let id = 'P';
    const letters = '0123456789abcdef';

    for (let i = 0; i < 10; i++) {
        id += letters[Math.floor(Math.random() * 16)];
    }

    return id;
}


// save progress after each answer so participants can resume
export function saveProgress(state) {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(state));
}

export function loadProgress() {
    const saved = localStorage.getItem(PROGRESS_KEY);

    if (saved===null) {
        return null;
    }
    return JSON.parse(saved);
}

export function clearProgress() {
    localStorage.removeItem(PROGRESS_KEY);
}


// keep completed responses on the same browser
export function archiveFinished(state) {
    const finished = loadFinishedRows();
    const all = finished.concat(state.rows);

    localStorage.setItem(FINISHED_KEY, JSON.stringify(all));
    clearProgress();
}

export function loadFinishedRows() {
    const saved = localStorage.getItem(FINISHED_KEY);

    if (saved === null) {
        return [];
    }

    return JSON.parse(saved);
}


// record one row for each answer
export function makeRow(state, trial, response, reactionTime, tabHidden) {
    let correct = '';
    let responseObject = '';
    let responseTag = '';

    if (trial.kind === 'yesno') {
        correct = response === trial.correctAnswer ? 1 : 0;
        responseObject = trial.options[0];
        responseTag = trial.optionTags[0];

    } else {
        responseObject = trial.options[response];
        responseTag = trial.optionTags[response];

        if (trial.kind === 'choice') {
            correct = response === trial.correctIndex ? 1 : 0;
        }
    }

    return {
        participant_id: state.participantId,
        group: state.group,
        left_out_dim: state.leftOutDim,
        trial_number: trial.trialNumber,
        phase: trial.phase,
        rule_number: trial.ruleNumber,
        trial_in_rule: trial.trialInRule,
        trial_kind: trial.kind,
        rule: trial.ruleText,
        rule_json: trial.rule,
        rule_kind: trial.ruleKind,
        rule_dims: trial.ruleDims.join('|'),
        feature_familiarity: trial.featureFamiliarity,
        examples: trial.examples,
        options: trial.options,
        option_tags: trial.optionTags,
        correct_index: trial.correctIndex,
        correct_answer: trial.correctAnswer,
        response: response,
        response_object: responseObject,
        response_tag: responseTag,
        correct: correct,
        rt_ms: Math.round(reactionTime),
        feedback_shown: trial.feedback,
        tab_hidden: tabHidden,
        resumed: state.timesResumed > 0,
        timestamp: new Date().toISOString()
    };
}


// format a value for CSV
function csvCell(value) {
    if (value === null || value === undefined) {
        return '';
    }

    if (typeof value === 'object') {
        value = JSON.stringify(value);
    }
    value = String(value);

    // add quotes if the value contains commas, quotes or new lines
    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
        value = '"' + value.replaceAll('"', '""') + '"';
    }

    return value;
}

// turn responses into CSV file
export function makeCSV(rows) {
    const lines = [COLUMNS.join(',')];

    for (const row of rows) {
        const cells = [];

        for (const column of COLUMNS) {
            cells.push(csvCell(row[column]));
        }

        lines.push(cells.join(','));
    }

    return lines.join('\n') + '\n';
}

// download responses
export function downloadCSV(filename, rows) {
    const blob = new Blob([makeCSV(rows)], { type: 'text/csv' });
    const link = document.createElement('a');

    link.href = URL.createObjectURL(blob);
    link.download = filename;

    document.body.appendChild(link);
    link.click();
    link.remove();
}

// keep track of responses waiting to be uploaded
function loadOutbox() {
    const saved = localStorage.getItem(OUTBOX_KEY);

    if (saved === null) {
        return [];
    }

    return JSON.parse(saved);
}

function saveOutbox(outbox) {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox));
}

export function rowsWaitingToSend() {
    return loadOutbox().length;
}

// add each response to upload queue
export function sendRowToSheet(row) {
    if (!GOOGLE_SHEET_URL) {
        return;
    }

    const outbox = loadOutbox();
    outbox.push(row);

    saveOutbox(outbox);
    sendWaitingRows();
}

let isSending = false;


// try uploading any responses still waiting
export async function sendWaitingRows() {
    if (!GOOGLE_SHEET_URL || isSending) {
        return;
    }

    isSending = true;

    try {
        while (loadOutbox().length > 0) {
            const row = loadOutbox()[0];

            // no-cors allows the request but does not confirm the sheet saved it
            await fetch(GOOGLE_SHEET_URL, {
                method: 'POST',
                mode: 'no-cors',
                headers: {
                    'Content-Type': 'text/plain;charset=utf-8'
                },
                body: JSON.stringify(row)
            });

            const outbox = loadOutbox();
            outbox.shift();
            saveOutbox(outbox);
        }

    } catch (error) {
        console.log('Could not send responses, trying again shortly', error);

        setTimeout(sendWaitingRows, 4000);
    }

    isSending = false;
}

// wait for the upload queue to finish
// an empty queue does not guarantee the sheet received the rows
export async function waitUntilSent() {
    for (let i = 0; i < 60; i++) {
        if (rowsWaitingToSend() === 0) {
            return true;
        }

        sendWaitingRows();

        await new Promise(function (resolve) {
            setTimeout(resolve, 330);
        });
    }

    return rowsWaitingToSend() === 0;
}
