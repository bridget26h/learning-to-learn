-- store one row for each participant's answer
CREATE TABLE IF NOT EXISTS public.responses (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    participant_id TEXT NOT NULL,
    "group" TEXT NOT NULL,
    left_out_dim TEXT NOT NULL,
    trial_number INTEGER NOT NULL,
    phase TEXT NOT NULL,
    rule_number INTEGER,
    trial_in_rule INTEGER,
    trial_kind TEXT NOT NULL,
    rule TEXT,
    rule_json JSONB,
    rule_kind TEXT,
    rule_dims TEXT,
    feature_familiarity TEXT,
    examples JSONB,
    options JSONB,
    option_tags JSONB,
    correct_index INTEGER,
    correct_answer TEXT,
    response TEXT,
    response_object JSONB,
    response_tag TEXT,
    correct INTEGER,
    rt_ms INTEGER,
    feedback_shown BOOLEAN,
    tab_hidden BOOLEAN,
    resumed BOOLEAN,
    "timestamp" TIMESTAMPTZ,

    -- prevent duplicate answers if a participant reconnects
    UNIQUE (participant_id, trial_number)
);

-- participants can submit answers but cannot read other people's data
ALTER TABLE public.responses ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.responses FROM anon, authenticated;

GRANT INSERT ON public.responses TO anon, authenticated;

CREATE POLICY "Allow participant submissions"
ON public.responses
FOR INSERT
TO anon, authenticated
WITH CHECK (
    participant_id <> ''
    AND trial_number >= 0
    AND "group" IN ('AND', 'OR', 'MIX', 'CONTROL')
);
