export type UserRole = 'owner' | 'worker' | 'admin';

export type CropStatus = 'planned' | 'growing' | 'harvested';

export type TaskStatus = 'todo' | 'done' | 'problem';

export type ActivityType =
  | 'planting'
  | 'treatment'
  | 'irrigation'
  | 'harvest'
  | 'note'
  | 'problem';

export type TransactionType = 'income' | 'expense';

export interface Profile {
  id: string;
  farm_id: string | null;
  name: string;
  phone: string;
  role: UserRole;
  active: boolean;
  must_change_password: boolean;
  created_at: string;
  updated_at: string;
  farms?: { name: string } | null;
}

export interface Farm {
  id: string;
  owner_id: string;
  name: string;
  location: string;
  created_at: string;
  updated_at: string;
}

export interface Field {
  id: string;
  farm_id: string;
  name: string;
  size_hectares: number;
  created_at: string;
  updated_at: string;
}

export interface CropCycle {
  id: string;
  field_id: string;
  crop_name: string;
  planted_on: string;
  expected_harvest_on: string | null;
  harvested_on: string | null;
  yield_kg: number | null;
  status: CropStatus;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: string;
  farm_id: string;
  field_id: string;
  crop_cycle_id: string | null;
  assigned_to: string;
  title: string;
  description: string;
  due_on: string;
  status: TaskStatus;
  status_updated_at: string;
  created_at: string;
  updated_at: string;
  pendingSync?: boolean;
}

export interface ActivityLog {
  id: string;
  field_id: string;
  crop_cycle_id: string | null;
  task_id: string | null;
  user_id: string;
  type: ActivityType;
  note: string;
  happened_at: string;
  created_at: string;
  updated_at: string;
  pendingSync?: boolean;
  author_name?: string;
}

export interface Transaction {
  id: string;
  farm_id: string;
  field_id: string | null;
  crop_cycle_id: string | null;
  type: TransactionType;
  category: string;
  amount_kobo: number;
  happened_on: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface FieldReportRow {
  field_id: string | null;
  field_name: string;
  size_hectares: number | null;
  yield_kg: number;
  income_kobo: number;
  expense_kobo: number;
  profit_kobo: number;
}
