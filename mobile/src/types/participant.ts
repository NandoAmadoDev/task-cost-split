export type Participant = {
  id: string;
  activity_id: string;
  name: string;
  email: string | null;
  created_at: string;
  updated_at: string;
};

export type CreateParticipantRequest = {
  name: string;
  email?: string | null;
};

export type UpdateParticipantRequest =
  Partial<CreateParticipantRequest>;
