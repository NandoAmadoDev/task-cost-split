/**
 * TASK-COST-SPLIT
 *
 * ETAPA 11.8.2
 * Divisão igualitária e personalizada de despesas.
 *
 * Os cálculos utilizam centavos para evitar
 * erros de precisão com valores monetários.
 */

// ========================================
// 1. TIPOS DE ENTRADA
// ========================================

export type SplitParticipant = {
  id: string;
  name: string;
};

export type SplitExpense = {
  id: string;
  paid_by_participant_id: string;

  // PostgreSQL NUMERIC pode chegar como string.
  amount: string | number;

  /**
   * undefined:
   *   Divisão igualitária entre todos.
   *
   * Array preenchido:
   *   Divisão apenas entre os selecionados.
   *
   * Array vazio:
   *   Configuração inválida.
   */
  participant_ids?: string[];
};

// ========================================
// 2. TIPOS DE SAÍDA
// ========================================

export type ParticipantBalance = {
  participant_id: string;
  name: string;

  // Quanto efetivamente pagou.
  paid: number;

  // Quanto deve assumir das despesas.
  share: number;

  // Positivo: tem a receber.
  // Negativo: tem a pagar.
  balance: number;
};

export type SplitTransfer = {
  from_participant_id: string;
  from_name: string;
  to_participant_id: string;
  to_name: string;
  amount: number;
};

export type SplitResult = {
  total: number;
  participant_count: number;
  expense_count: number;
  balances: ParticipantBalance[];
  transfers: SplitTransfer[];
};

// ========================================
// 3. CONVERSÃO SEGURA DE VALORES
// ========================================

function toCents(value: string | number): number {
  if (typeof value === "number") {
    if (
      !Number.isFinite(value) ||
      value <= 0 ||
      value > 9999999999.99
    ) {
      throw new Error("Valor da despesa inválido.");
    }

    const cents = Math.round(value * 100);

    if (
      !Number.isSafeInteger(cents) ||
      Math.abs(value - cents / 100) > 0.000001
    ) {
      throw new Error(
        "A despesa deve ter no máximo duas casas decimais."
      );
    }

    return cents;
  }

  const normalized = value.trim();

  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    throw new Error("Formato de valor inválido.");
  }

  const [integerPart, decimalPart = ""] =
    normalized.split(".");

  const cents =
    Number(integerPart) * 100 +
    Number(decimalPart.padEnd(2, "0"));

  if (
    !Number.isSafeInteger(cents) ||
    cents <= 0 ||
    cents > 999999999999
  ) {
    throw new Error("Valor da despesa inválido.");
  }

  return cents;
}

function toReais(cents: number): number {
  return cents / 100;
}

// ========================================
// 4. DISTRIBUIR CENTAVOS
// ========================================

/**
 * Divide um valor igualmente entre os IDs
 * informados, sem perder nenhum centavo.
 *
 * A ordem dos IDs deve ser determinística.
 */
function distributeCents(
  amountCents: number,
  participantIds: string[],
  shareById: Map<string, number>
): void {
  if (participantIds.length === 0) {
    throw new Error(
      "Não é possível dividir uma despesa sem participantes."
    );
  }

  const count = participantIds.length;

  const baseShareCents = Math.floor(
    amountCents / count
  );

  const remainingCents = amountCents % count;

  participantIds.forEach((participantId, index) => {
    const shareCents =
      baseShareCents +
      (index < remainingCents ? 1 : 0);

    const previousShare =
      shareById.get(participantId) ?? 0;

    const nextShare = previousShare + shareCents;

    if (!Number.isSafeInteger(nextShare)) {
      throw new Error(
        "O total por participante ultrapassa o limite permitido."
      );
    }

    shareById.set(participantId, nextShare);
  });
}

// ========================================
// 5. CALCULAR DIVISÃO
// ========================================

export function calculateSplit(
  participants: SplitParticipant[],
  expenses: SplitExpense[]
): SplitResult {

  // --------------------------------------
  // VALIDAR PARTICIPANTES
  // --------------------------------------

  const ids = new Set<string>();

  for (const participant of participants) {
    if (
      !participant.id ||
      ids.has(participant.id)
    ) {
      throw new Error(
        "Participante inválido ou duplicado."
      );
    }

    ids.add(participant.id);
  }

  if (participants.length === 0) {
    if (expenses.length > 0) {
      throw new Error(
        "Não é possível dividir despesas sem participantes."
      );
    }

    return {
      total: 0,
      participant_count: 0,
      expense_count: 0,
      balances: [],
      transfers: [],
    };
  }

  // A mesma ordenação já utilizada na versão
  // anterior, inclusive para distribuir restos.
  const orderedParticipants = [...participants].sort(
    (a, b) =>
      a.name.localeCompare(b.name, "pt-BR") ||
      a.id.localeCompare(b.id)
  );

  const orderedIds = orderedParticipants.map(
    (participant) => participant.id
  );

  // --------------------------------------
  // INICIALIZAR PAGAMENTOS E COTAS
  // --------------------------------------

  const paidById = new Map<string, number>();
  const shareById = new Map<string, number>();

  for (const participant of orderedParticipants) {
    paidById.set(participant.id, 0);
    shareById.set(participant.id, 0);
  }

  let totalCents = 0;

  /**
   * Para manter o resultado histórico:
   * despesas sem participant_ids são somadas
   * antes de aplicar a divisão igualitária.
   */
  let legacyEqualTotalCents = 0;

  // --------------------------------------
  // PROCESSAR CADA DESPESA
  // --------------------------------------

  for (const expense of expenses) {
    const payerId = expense.paid_by_participant_id;

    if (!paidById.has(payerId)) {
      throw new Error(
        "Uma despesa possui pagador não vinculado à atividade."
      );
    }

    const amountCents = toCents(expense.amount);

    totalCents += amountCents;

    if (!Number.isSafeInteger(totalCents)) {
      throw new Error(
        "O total de despesas ultrapassa o limite permitido."
      );
    }

    // Registrar quanto o pagador desembolsou.
    const previousPaid =
      paidById.get(payerId) ?? 0;

    paidById.set(
      payerId,
      previousPaid + amountCents
    );

    // ------------------------------------
    // DESPESA IGUALITÁRIA
    // ------------------------------------

    if (expense.participant_ids === undefined) {
      legacyEqualTotalCents += amountCents;
      continue;
    }

    // ------------------------------------
    // DESPESA PERSONALIZADA
    // ------------------------------------

    if (
      !Array.isArray(expense.participant_ids) ||
      expense.participant_ids.length === 0
    ) {
      throw new Error(
        "A despesa personalizada deve possuir participantes."
      );
    }

    const selectedIds = new Set(
      expense.participant_ids
    );

    if (
      selectedIds.size !==
      expense.participant_ids.length
    ) {
      throw new Error(
        "A despesa contém participantes duplicados."
      );
    }

    // Validar se cada participante selecionado
    // pertence à atividade.
    for (const selectedId of selectedIds) {
      if (!ids.has(selectedId)) {
        throw new Error(
          "Uma despesa possui participante não vinculado à atividade."
        );
      }
    }

    // Ordenação fixa para distribuir centavos
    // independentemente da ordem enviada.
    const selectedOrderedIds = orderedIds.filter(
      (participantId) => selectedIds.has(participantId)
    );

    distributeCents(
      amountCents,
      selectedOrderedIds,
      shareById
    );
  }

  // --------------------------------------
  // DIVISÃO DAS DESPESAS ANTIGAS
  // --------------------------------------

  // Preserva o resultado do cálculo anterior
  // para despesas sem seleção personalizada.
  if (legacyEqualTotalCents > 0) {
    distributeCents(
      legacyEqualTotalCents,
      orderedIds,
      shareById
    );
  }

  // --------------------------------------
  // CALCULAR SALDOS INDIVIDUAIS
  // --------------------------------------

  const internalBalances = orderedParticipants.map(
    (participant) => {
      const paidCents =
        paidById.get(participant.id) ?? 0;

      const shareCents =
        shareById.get(participant.id) ?? 0;

      const balanceCents =
        paidCents - shareCents;

      return {
        participant,
        paidCents,
        shareCents,
        balanceCents,
      };
    }
  );

  // --------------------------------------
  // IDENTIFICAR DEVEDORES
  // --------------------------------------

  const debtors = internalBalances
    .filter((item) => item.balanceCents < 0)
    .map((item) => ({
      participant: item.participant,
      remainingCents: -item.balanceCents,
    }));

  // --------------------------------------
  // IDENTIFICAR CREDORES
  // --------------------------------------

  const creditors = internalBalances
    .filter((item) => item.balanceCents > 0)
    .map((item) => ({
      participant: item.participant,
      remainingCents: item.balanceCents,
    }));

  // --------------------------------------
  // GERAR TRANSFERÊNCIAS
  // --------------------------------------

  const transfers: SplitTransfer[] = [];

  let debtorIndex = 0;
  let creditorIndex = 0;

  while (
    debtorIndex < debtors.length &&
    creditorIndex < creditors.length
  ) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];

    const amountCents = Math.min(
      debtor.remainingCents,
      creditor.remainingCents
    );

    transfers.push({
      from_participant_id: debtor.participant.id,
      from_name: debtor.participant.name,
      to_participant_id: creditor.participant.id,
      to_name: creditor.participant.name,
      amount: toReais(amountCents),
    });

    debtor.remainingCents -= amountCents;
    creditor.remainingCents -= amountCents;

    if (debtor.remainingCents === 0) {
      debtorIndex++;
    }

    if (creditor.remainingCents === 0) {
      creditorIndex++;
    }
  }

  // --------------------------------------
  // PREPARAR RESULTADO
  // --------------------------------------

  const balances: ParticipantBalance[] =
    internalBalances.map((item) => ({
      participant_id: item.participant.id,
      name: item.participant.name,
      paid: toReais(item.paidCents),
      share: toReais(item.shareCents),
      balance: toReais(item.balanceCents),
    }));

  return {
    total: toReais(totalCents),
    participant_count: orderedParticipants.length,
    expense_count: expenses.length,
    balances,
    transfers,
  };
}
