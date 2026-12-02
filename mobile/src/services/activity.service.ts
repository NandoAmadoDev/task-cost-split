import { api } from "./api";

import type {
  Activity,
  CreateActivityRequest,
  UpdateActivityRequest,
} from "../types/activity";

export const activityService = {
  // Listar atividades do usuário
  async getAll(): Promise<Activity[]> {
    const response = await api.get<Activity[]>(
      "/activities"
    );

    return response.data;
  },

  // Consultar uma atividade pelo ID
  async getById(id: string): Promise<Activity> {
    const response = await api.get<Activity>(
      `/activities/${encodeURIComponent(id)}`
    );

    return response.data;
  },

  // Cadastrar uma atividade
  async create(
    data: CreateActivityRequest
  ): Promise<Activity> {
    const response = await api.post<Activity>(
      "/activities",
      data
    );

    return response.data;
  },

  // Atualizar uma atividade
  async update(
    id: string,
    data: UpdateActivityRequest
  ): Promise<Activity> {
    const response = await api.put<Activity>(
      `/activities/${encodeURIComponent(id)}`,
      data
    );

    return response.data;
  },

  // Excluir uma atividade
  async remove(id: string): Promise<void> {
    await api.delete(
      `/activities/${encodeURIComponent(id)}`
    );
  },
};
