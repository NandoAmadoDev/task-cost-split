
export type PixKeyType =
  | "cpf"
  | "cnpj"
  | "email"
  | "phone"
  | "random";

export type ParticipantPixFields = {
  pix_key_type?: PixKeyType | null;
  pix_key?: string | null;
  pix_holder_name?: string | null;
  pix_city?: string | null;
};

export type Participant = {
  id: string;
  activity_id: string;
  name: string;
  email: string | null;
  created_at: string;
  updated_at: string;
} & ParticipantPixFields;

export type CreateParticipantRequest = {
  name: string;
  email?: string | null;
} & ParticipantPixFields;

export type UpdateParticipantRequest =
  Partial<CreateParticipantRequest>;
