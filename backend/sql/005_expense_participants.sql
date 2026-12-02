-- ============================================
-- TASK-COST-SPLIT
-- MIGRAÇÃO 005
-- Participantes vinculados a cada despesa
-- ============================================

BEGIN;

CREATE TABLE IF NOT EXISTS expense_participants (
    expense_id UUID NOT NULL,
    participant_id UUID NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT expense_participants_pk
        PRIMARY KEY (expense_id, participant_id),

    CONSTRAINT expense_participants_expense_fk
        FOREIGN KEY (expense_id)
        REFERENCES expenses(id)
        ON DELETE CASCADE,

    CONSTRAINT expense_participants_participant_fk
        FOREIGN KEY (participant_id)
        REFERENCES activity_participants(id)
        ON DELETE RESTRICT
);

-- Melhora consultas por participante.
CREATE INDEX IF NOT EXISTS idx_expense_participants_participant
    ON expense_participants (participant_id);

COMMIT;
