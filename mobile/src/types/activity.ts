export type ActivityStatus =
  | "active"
  | "completed"
  | "cancelled";

export type Activity = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  status: ActivityStatus;
  created_at: string;
  updated_at: string;
};

export type CreateActivityRequest = {
  title: string;
  description?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  status?: ActivityStatus;
};

export type UpdateActivityRequest =
  Partial<CreateActivityRequest>;
