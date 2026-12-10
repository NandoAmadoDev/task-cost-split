
-- ============================================
-- TASK-COST-SPLIT
-- MIGRAÇÃO 004 - DESPESAS
-- ============================================

-- Permite gerar UUIDs, caso ainda não esteja ativo.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================
-- 1. CRIAR TABELA DE DESPESAS
-- ============================================

CREATE TABLE IF NOT EXISTS expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Atividade à qual pertence a despesa
    activity_id UUID NOT NULL,

    -- Participante responsável pelo pagamento
    paid_by_participant_id UUID NOT NULL,

    -- Informações da despesa
    description VARCHAR(150) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    category VARCHAR(40) NOT NULL DEFAULT 'other',
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,

    -- Auditoria
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Relacionamento com atividades
    CONSTRAINT fk_expenses_activity
        FOREIGN KEY (activity_id)
        REFERENCES activities(id)
        ON DELETE CASCADE,

    -- Relacionamento com participantes
    CONSTRAINT fk_expenses_participant
        FOREIGN KEY (paid_by_participant_id)
        REFERENCES activity_participants(id)
        ON DELETE RESTRICT,

    -- Não permitir valores negativos ou zerados
    CONSTRAINT chk_expenses_amount
        CHECK (amount > 0),

    -- Não permitir descrição vazia
    CONSTRAINT chk_expenses_description
        CHECK (LENGTH(TRIM(description)) >= 2)
);

-- ============================================
-- 2. GARANTIR QUE QUEM PAGOU PARTICIPA
--    DA MESMA ATIVIDADE
-- ============================================

-- Uma chave composta permite validar os dois IDs.
CREATE UNIQUE INDEX IF NOT EXISTS
    ux_activity_participants_activity_id_id
ON activity_participants(activity_id, id);

-- Adiciona a constraint somente se não existir.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'fk_expenses_payer_same_activity'
          AND conrelid = 'public.expenses'::regclass
    ) THEN
        ALTER TABLE public.expenses
            ADD CONSTRAINT fk_expenses_payer_same_activity
            FOREIGN KEY (activity_id, paid_by_participant_id)
            REFERENCES public.activity_participants(activity_id, id);
    END IF;
END
$$;

-- ============================================
-- 3. ÍNDICES PARA CONSULTAS
-- ============================================

CREATE INDEX IF NOT EXISTS idx_expenses_activity
    ON expenses(activity_id);

CREATE INDEX IF NOT EXISTS idx_expenses_paid_by
    ON expenses(paid_by_participant_id);

CREATE INDEX IF NOT EXISTS idx_expenses_date
    ON expenses(expense_date);

-- ============================================
-- 4. VERIFICAR ESTRUTURA
-- ============================================

SELECT
    column_name,
    data_type,
    is_nullable
FROM information_schema.columns
WHERE table_name = 'expenses'
  AND table_schema = 'public'
ORDER BY ordinal_position;
