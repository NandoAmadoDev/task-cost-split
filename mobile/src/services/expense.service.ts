import { api } from "./api";

// ========================================
// 1. TIPOS DAS DESPESAS
// ========================================

export type Expense = {
  id: string;
  activity_id: string;
  paid_by_participant_id: string;
  description: string;

  // PostgreSQL NUMERIC pode retornar string.
  amount: number | string;

  category: string;
  expense_date: string;
  created_at: string;
  updated_at: string;

  /**
   * null: divisão igualitária entre todos.
   * string[]: divisão personalizada.
   */
  participant_ids: string[] | null;
};

export type CreateExpenseRequest = {
  paid_by_participant_id: string;
  description: string;
  amount: number;
  category: string;
  expense_date: string;

  /**
   * Omitido: dividir entre todos.
   * Array preenchido: participantes selecionados.
   */
  participant_ids?: string[];
};

export type UpdateExpenseRequest =
  Partial<Omit<CreateExpenseRequest, "participant_ids">> & {
    /**
     * undefined: preservar configuração atual.
     * null: voltar à divisão entre todos.
     * string[]: definir divisão personalizada.
     */
    participant_ids?: string[] | null;
  };

// ========================================
// 2. ENDPOINT BASE
// ========================================

function basePath(activityId: string): string {
  return `/activities/${encodeURIComponent(activityId)}/expenses`;
}

// ========================================
// 3. SERVIÇO DE DESPESAS
// ========================================

export const expenseService = {
  // Listar despesas da atividade
  async getAll(activityId: string): Promise<Expense[]> {
    const response = await api.get<Expense[]>(
      basePath(activityId)
    );

    return response.data;
  },

  // Consultar despesa por ID
  async getById(
    activityId: string,
    expenseId: string
  ): Promise<Expense> {
    const response = await api.get<Expense>(
      `${basePath(activityId)}/${encodeURIComponent(expenseId)}`
    );

    return response.data;
  },

  // Cadastrar despesa
  async create(
    activityId: string,
    data: CreateExpenseRequest
  ): Promise<Expense> {
    const response = await api.post<Expense>(
      basePath(activityId),
      data
    );

    return response.data;
  },

  // Atualizar despesa
  async update(
    activityId: string,
    expenseId: string,
    data: UpdateExpenseRequest
  ): Promise<Expense> {
    const response = await api.put<Expense>(
      `${basePath(activityId)}/${encodeURIComponent(expenseId)}`,
      data
    );

    return response.data;
  },

  // Excluir despesa
  async remove(
    activityId: string,
    expenseId: string
  ): Promise<void> {
    await api.delete(
      `${basePath(activityId)}/${encodeURIComponent(expenseId)}`
    );
  },
};
