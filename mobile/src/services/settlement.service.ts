import { api } from "./api";

export type Settlement = {
  id: string;
  activity_id: string;
  from_participant_id: string;
  from_name: string;
  to_participant_id: string;
  to_name: string;
  amount: number | string;
  paid_at: string;
  note: string | null;
  created_at: string;
};

export type CreateSettlementRequest = {
  from_participant_id: string;
  to_participant_id: string;
  amount: number;
  note?: string | null;
};

function basePath(activityId: string): string {
  return `/activities/${encodeURIComponent(activityId)}/settlements`;
}

export const settlementService = {
  async getAll(activityId: string): Promise<Settlement[]> {
    const response = await api.get<Settlement[]>(basePath(activityId));
    return response.data;
  },
  async create(activityId: string, data: CreateSettlementRequest): Promise<Settlement> {
    const response = await api.post<Settlement>(basePath(activityId), data);
    return response.data;
  },
  async remove(activityId: string, settlementId: string): Promise<void> {
    await api.delete(`${basePath(activityId)}/${encodeURIComponent(settlementId)}`);
  },
};
