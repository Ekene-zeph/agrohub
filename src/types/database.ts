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
  /** Free text, e.g. "Maize, tomatoes". */
  main_crops?: string;
  /** Free text, e.g. "Goats, layers". */
  main_animals?: string;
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
  /** Legacy: login account the task was assigned to. Agrohub assigns to named workers instead. */
  assigned_to?: string | null;
  /** The named worker (farm_workers.id) doing the task. */
  worker_id: string | null;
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

/** A worker added by name. Workers do not log in; the manager tracks their tasks. */
export interface FarmWorker {
  id: string;
  farm_id: string;
  name: string;
  phone: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type AnimalKind = 'cattle' | 'goat' | 'sheep' | 'pig' | 'poultry' | 'other';

export interface Animal {
  id: string;
  farm_id: string;
  /** Ear tag or ID the farmer uses, e.g. "G-014". */
  tag: string;
  kind: AnimalKind;
  name: string;
  vaccine_name: string;
  next_vaccination_on: string | null;
  notes: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type AnimalProduct = 'milk' | 'eggs';

export interface AnimalLog {
  id: string;
  farm_id: string;
  animal_id: string | null;
  product: AnimalProduct;
  /** Litres of milk or number of eggs. */
  quantity: number;
  logged_on: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export type InputKind = 'fertiliser' | 'feed' | 'fuel' | 'seed' | 'chemical' | 'other';

export interface FarmInput {
  id: string;
  farm_id: string;
  name: string;
  kind: InputKind;
  /** e.g. "bags", "kg", "litres". */
  unit: string;
  /** Show a low-stock alert at or below this amount. */
  low_stock_level: number;
  created_at: string;
  updated_at: string;
}

export interface InputMovement {
  id: string;
  farm_id: string;
  input_id: string;
  /** Positive when stock is added (bought), negative when used. */
  quantity: number;
  happened_on: string;
  note: string;
  created_at: string;
  updated_at: string;
}
