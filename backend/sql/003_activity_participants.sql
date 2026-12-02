-- ============================================
-- TASK-COST-SPLIT
-- ETAPA 11.1 - PARTICIPANTES DAS ATIVIDADES
-- ============================================

CREATE TABLE IF NOT EXISTS activity_participants (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Atividade à qual o participante pertence
    activity_id UUID NOT NULL
        REFERENCES activities(id)
        ON DELETE CASCADE,

    -- Nome do participante
    name VARCHAR(150) NOT NULL,

    -- E-mail opcional
    email VARCHAR(255),

    -- Controle de datas
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Impede nomes vazios
    CONSTRAINT chk_participant_name
        CHECK (LENGTH(TRIM(name)) >= 2)
);

-- Otimiza listagem por atividade
CREATE INDEX IF NOT EXISTS
    idx_activity_participants_activity
ON activity_participants(activity_id);

-- Evita duplicar e-mails dentro da mesma atividade,
-- quando o e-mail estiver preenchido.
CREATE UNIQUE INDEX IF NOT EXISTS
    uq_activity_participants_email
ON activity_participants(
    activity_id,
    LOWER(email)
)
WHERE email IS NOT NULL;
