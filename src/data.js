import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const PROGRESS_KEY = 'thinkagain-progress';
const FINISHED_KEY = 'thinkagain-finished';
const OUTBOX_KEY = 'thinkagain-outbox';
const API_URL = SUPABASE_URL + '/rest/v1/responses';

// columns saved for each answer
export const COLUMNS = [
    'participant_id', 'group', 'left_out_dim', 'trial_number',
    'phase', 'rule_number', 'trial_in_rule', 'trial_kind',
    'rule', 'rule_json', 'rule_kind', 'rule_dims',
    'feature_familiarity', 'examples', 'options', 'option_tags',
    'correct_index', 'correct_answer', 'response', 'response_object',
    'response_tag', 'correct', 'rt_ms', 'feedback_shown',
    'tab_hidden', 'resumed', 'timestamp'
];

// create an ID for each participant
export function makeParticipantId() {
    const fromLink = new URLSearchParams(window.location.search).get('PROLIFIC_PID');

    if (fromLink) {
        return fromLink;
    }

    return 'P' + crypto.randomUUID();
}

// save progress so participants can continue later
export function saveProgress(state) {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(state));
}

export function loadProgress() {
    const saved = localStorage.getItem(PROGRESS_KEY);

    if (!saved) {
        return null;
    }
    return JSON.parse(saved);
}

export function clearProgress() {
    localStorage.removeItem(PROGRESS_KEY);
}


// keep completed responses as a local backup
export function archiveFinished(state) {
    const finished = loadFinishedRows();
    const allRows = finished.concat(state.rows);

    localStorage.setItem(FINISHED_KEY, JSON.stringify(allRows));
    clearProgress();
}

export function loadFinishedRows() {
    const saved = localStorage.getItem(FINISHED_KEY);

    if (!saved) {
        return [];
    }

    return JSON.parse(saved);
}


// record one answer with its rule and response time
export function makeRow(state, trial, response, reactionTime, tabHidden) {
    let correct = null;
    let responseObject = null;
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
        examples: trial.examples || [],
        options: trial.options,
        option_tags: trial.optionTags,
        correct_index: trial.correctIndex,
        correct_answer: trial.correctAnswer,
        response: String(response),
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


// format values for a CSV file
function csvCell(value) {
    if (value === null || value === undefined) {
        return '';
    }

    if (typeof value === 'object') {
        value = JSON.stringify(value);
    }

    value = String(value);

    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
        value = '"' + value.replaceAll('"', '""') + '"';
    }

    return value;
}


// keep CSV export as a backup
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

export function downloadCSV(filename, rows) {
    const blob = new Blob([makeCSV(rows)], { type: 'text/csv' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(function () {
        URL.revokeObjectURL(url);
    }, 1000);
}


// save answers locally until Supabase accepts them
function loadOutbox() {
    const saved = localStorage.getItem(OUTBOX_KEY);

    if (!saved) {
        return [];
    }

    return JSON.parse(saved);
}

function saveOutbox(rows) {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(rows));
}

export function rowsWaitingToSend() {
    return loadOutbox().length;
}


// send one answer to the database
async function uploadRow(row) {
    const result = await fetch(API_URL, {
        method: 'POST',
        headers: {
            'apikey': SUPABASE_KEY,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal'
        },
        body: JSON.stringify(row)
    });

    if (result.ok) {
        return;
    }

    const errorText = await result.text();

    // the answer was already saved, so we do not need to send it again
    if (result.status === 409) {
        try {
            const error = JSON.parse(errorText);

            if (error.code === '23505') {
                return;
            }
        } catch (error) {
            // leave the row in the queue if the error is unclear
        }
    }

    throw new Error('Supabase error ' + result.status + ': ' + errorText);
}

// send a completed set of answers in one request
async function uploadBatch(rows) {
    const result = await fetch(API_URL, {
        method: 'POST',
        headers: {
            'apikey': SUPABASE_KEY,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal'
        },
        body: JSON.stringify(rows)
    });

    if (result.ok) {
        return;
    }

    const errorText = await result.text();

    // If some answers already exist, use the original
    // one-at-a-time method to handle duplicates safely.
    if (result.status === 409) {
        for (const row of rows) {
            await uploadRow(row);
        }
        return;
    }

    throw new Error('Supabase error ' + result.status + ': ' + errorText);
}
let isSending = false;
let retryTimer = null;


// send queued answers together instead of one at a time
export async function sendWaitingRows() {
    if (isSending) {
        return;
    }

    isSending = true;
    let failed = false;

    try {
        while (rowsWaitingToSend() > 0) {
            // Send up to 108 answers in one request.
            const batch = loadOutbox().slice(0, 108);

            await uploadBatch(batch);

            // Only remove answers after Supabase accepts them.
            const outbox = loadOutbox();
            outbox.splice(0, batch.length);
            saveOutbox(outbox);
        }

    } catch (error) {
        failed = true;
        console.error('Could not save answers:', error);

    } finally {
        isSending = false;
    }

    // Retry later if the connection failed.
    if (failed && retryTimer === null) {
        retryTimer = setTimeout(function () {
            retryTimer = null;
            sendWaitingRows();
        }, 5000);
    }
}


// add an answer to the queue and try sending it
export function sendRowToSheet(row) {
    const outbox = loadOutbox();

    outbox.push(row);
    saveOutbox(outbox);

    sendWaitingRows();
}


// queue a completed session before uploading
export function sendCompletedSession(rows) {
    const outbox = loadOutbox();

    outbox.push(...rows);
    saveOutbox(outbox);

    sendWaitingRows();
}


// check whether all answers have been uploaded
export async function waitUntilSent() {
    await sendWaitingRows();

    for (let i = 0; i < 40; i++) {
        if (rowsWaitingToSend() === 0) {
            return true;
        }

        await new Promise(function (resolve) {
            setTimeout(resolve, 500);
        });

        await sendWaitingRows();
    }

    return rowsWaitingToSend() === 0;
}
