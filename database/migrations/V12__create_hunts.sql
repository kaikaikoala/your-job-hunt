CREATE TABLE hunts (
    hunt_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(user_id),
    name        VARCHAR(255) NOT NULL,
    description TEXT,
    start_date  DATE NOT NULL,
    end_date    DATE,
    status      VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT hunts_status_valid CHECK (status IN ('active', 'complete')),
    CONSTRAINT hunts_end_date_matches_status CHECK (
        (status = 'active' AND end_date IS NULL) OR
        (status = 'complete' AND end_date IS NOT NULL)
    ),
    CONSTRAINT hunts_end_after_start CHECK (end_date IS NULL OR end_date >= start_date),
    CONSTRAINT hunts_id_user_unique UNIQUE (hunt_id, user_id)
);

CREATE INDEX idx_hunts_user_id ON hunts (user_id);
