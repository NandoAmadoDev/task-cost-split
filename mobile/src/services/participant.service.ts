
import { api } from "./api";

import type {
  Participant,
  CreateParticipantRequest,
  UpdateParticipantRequest,
} from "../types/participant";

// ========================================
// SERVIÇO DE PARTICIPANTES
// Comunicação com o backend Node.js
// ========================================

function basePath(activityId: string): string {
  return `/activities/${encodeURIComponent(activityId)}/participants`;
}

export const participantService = {
  // Listar participantes de uma atividade
  async getAll(activityId: string): Promise<Participant[]> {
    const response = await api.get<Participant[]>(
      basePath(activityId)
    );

    return response.data;
  },

  // Consultar participante por ID
  async getById(
    activityId: string,
    participantId: string
  ): Promise<Participant> {
    const response = await api.get<Participant>(
      `${basePath(activityId)}/${encodeURIComponent(participantId)}`
    );

    return response.data;
  },

  // Cadastrar participante
  async create(
    activityId: string,
    data: CreateParticipantRequest
  ): Promise<Participant> {
    const response = await api.post<Participant>(
      basePath(activityId),
      data
    );

    return response.data;
  },

  // Atualizar participante
  async update(
    activityId: string,
    participantId: string,
    data: UpdateParticipantRequest
  ): Promise<Participant> {
    const response = await api.put<Participant>(
      `${basePath(activityId)}/${encodeURIComponent(participantId)}`,
      data
    );

    return response.data;
  },

  // Excluir participante
  async remove(
    activityId: string,
    participantId: string
  ): Promise<void> {
    await api.delete(
      `${basePath(activityId)}/${encodeURIComponent(participantId)}`
    );
  },
};
