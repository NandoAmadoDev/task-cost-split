CREATE TABLE IF NOT EXISTS activities (
    id UUID PRIMARY KEY,

    user_id UUID NOT NULL
        REFERENCES users(id)
        ON DELETE CASCADE,

    title VARCHAR(150) NOT NULL,

    description TEXT,

    start_date DATE,

    end_date DATE,

    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'completed', 'cancelled')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT activities_dates_check
        CHECK (
            end_date IS NULL
            OR start_date IS NULL
            OR end_date >= start_date
        )
);

CREATE INDEX IF NOT EXISTS idx_activities_user_id
    ON activities(user_id);

CREATE INDEX IF NOT EXISTS idx_activities_status
    ON activities(status);
