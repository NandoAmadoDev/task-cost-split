-- ============================================
-- TASK-COST-SPLIT
-- ETAPA 11.9.1
-- MIGRAÇÃO 006
--
-- Registro de pagamentos entre participantes.
-- ============================================

BEGIN;

-- Permite relacionamentos que verificam
-- participante e atividade conjuntamente.

CREATE UNIQUE INDEX IF NOT EXISTS
    idx_activity_participants_activity_id_id
ON activity_participants (activity_id, id);


-- ============================================
-- TABELA DE PAGAMENTOS
-- ============================================

CREATE TABLE IF NOT EXISTS settlements (

    -- UUID gerado pela API.
    id UUID PRIMARY KEY,

    -- Atividade à qual pertence o pagamento.
    activity_id UUID NOT NULL,

    -- Participante que realizou o pagamento.
    from_participant_id UUID NOT NULL,

    -- Participante que recebeu o pagamento.
    to_participant_id UUID NOT NULL,

    -- Valor efetivamente transferido.
    amount NUMERIC(12,2) NOT NULL,

    -- Data e hora informadas/registradas
    -- para o pagamento.
    paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Observação opcional.
    note VARCHAR(500),

    -- Data e hora de cadastro do registro.
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- ========================================
    -- RESTRIÇÕES
    -- ========================================

    CONSTRAINT settlements_activity_fk
        FOREIGN KEY (activity_id)
        REFERENCES activities(id)
        ON DELETE CASCADE,

    -- Garante que o pagador pertença
    -- à atividade do pagamento.
    CONSTRAINT settlements_from_participant_fk
        FOREIGN KEY (activity_id, from_participant_id)
        REFERENCES activity_participants(activity_id, id)
        ON DELETE RESTRICT,

    -- Garante que o recebedor pertença
    -- à mesma atividade.
    CONSTRAINT settlements_to_participant_fk
        FOREIGN KEY (activity_id, to_participant_id)
        REFERENCES activity_participants(activity_id, id)
        ON DELETE RESTRICT,

    -- Não permitir pagamentos de valor zero
    -- ou negativo.
    CONSTRAINT settlements_amount_check
        CHECK (amount > 0),

    -- Impedir transferência para si mesmo.
    CONSTRAINT settlements_distinct_participants_check
        CHECK (from_participant_id <> to_participant_id)
);


-- ============================================
-- ÍNDICES PARA CONSULTAS
-- ============================================

CREATE INDEX IF NOT EXISTS
    idx_settlements_activity
ON settlements (activity_id, paid_at DESC);


CREATE INDEX IF NOT EXISTS
    idx_settlements_from_participant
ON settlements (from_participant_id);


CREATE INDEX IF NOT EXISTS
    idx_settlements_to_participant
ON settlements (to_participant_id);


COMMIT;
