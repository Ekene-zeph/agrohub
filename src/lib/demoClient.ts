import { isDateOnOrAfter, normalizePhone, phoneToSyntheticEmail, todayLagosDate } from './format';
import type {
  ActivityLog,
  CropCycle,
  Farm,
  Field,
  FieldReportRow,
  Profile,
  Task,
  Transaction,
} from '../types/database';

interface DemoUserRecord {
  profile: Profile;
  password: string;
}

interface DemoDbState {
  users: DemoUserRecord[];
  farms: Farm[];
  fields: Field[];
  crop_cycles: CropCycle[];
  tasks: Task[];
  activity_logs: ActivityLog[];
  transactions: Transaction[];
  currentUserId: string | null;
}

const STORAGE_KEY = 'farmwise_demo_db_v1';

function createSeedState(): DemoDbState {
  const now = new Date().toISOString();
  const today = todayLagosDate();
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const workerId = '22222222-2222-4222-8222-222222222222';
  const worker2Id = '33333333-3333-4333-8333-333333333333';
  const adminId = '99999999-9999-4999-8999-999999999999';
  const farmId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const field1Id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  const field2Id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  const cycle1Id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  const cycle2Id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
  const task1Id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
  const task2Id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
  const task3Id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3';

  return {
    currentUserId: ownerId,
    farms: [
      {
        id: farmId,
        owner_id: ownerId,
        name: 'Green Valley Farm',
        location: 'Zaria, Kaduna',
        created_at: now,
        updated_at: now,
      },
    ],
    users: [
      {
        password: 'password123',
        profile: {
          id: ownerId,
          farm_id: farmId,
          name: 'Amina Bello',
          phone: '+2348012345678',
          role: 'owner',
          active: true,
          must_change_password: false,
          created_at: now,
          updated_at: now,
        },
      },
      {
        password: 'password123',
        profile: {
          id: workerId,
          farm_id: farmId,
          name: 'Musa Ibrahim',
          phone: '+2348098765432',
          role: 'worker',
          active: true,
          must_change_password: false,
          created_at: now,
          updated_at: now,
        },
      },
      {
        password: 'password123',
        profile: {
          id: worker2Id,
          farm_id: farmId,
          name: 'Grace Okafor',
          phone: '+2348055512345',
          role: 'worker',
          active: true,
          must_change_password: false,
          created_at: now,
          updated_at: now,
        },
      },
      {
        password: 'Admin123!',
        profile: {
          id: adminId,
          farm_id: null,
          name: 'System Admin',
          phone: '+2348000000001',
          role: 'admin',
          active: true,
          must_change_password: false,
          created_at: now,
          updated_at: now,
        },
      },
    ],
    fields: [
      {
        id: field1Id,
        farm_id: farmId,
        name: 'North Plot',
        size_hectares: 3.5,
        created_at: now,
        updated_at: now,
      },
      {
        id: field2Id,
        farm_id: farmId,
        name: 'Riverbank Plot',
        size_hectares: 2.0,
        created_at: now,
        updated_at: now,
      },
    ],
    crop_cycles: [
      {
        id: cycle1Id,
        field_id: field1Id,
        crop_name: 'Maize (Oba Super 6)',
        planted_on: '2026-05-12',
        expected_harvest_on: '2026-09-05',
        harvested_on: '2026-09-08',
        yield_kg: 4200,
        status: 'harvested',
        created_at: now,
        updated_at: now,
      },
      {
        id: cycle2Id,
        field_id: field2Id,
        crop_name: 'Tomatoes (Roma VF)',
        planted_on: '2026-10-15',
        expected_harvest_on: '2027-01-10',
        harvested_on: null,
        yield_kg: null,
        status: 'growing',
        created_at: now,
        updated_at: now,
      },
    ],
    tasks: [
      {
        id: task1Id,
        farm_id: farmId,
        field_id: field2Id,
        crop_cycle_id: cycle2Id,
        assigned_to: workerId,
        title: 'Irrigate tomato beds',
        description: 'Run drip lines for 45 minutes in the morning.',
        due_on: today,
        status: 'todo',
        status_updated_at: now,
        created_at: now,
        updated_at: now,
      },
      {
        id: task2Id,
        farm_id: farmId,
        field_id: field2Id,
        crop_cycle_id: cycle2Id,
        assigned_to: workerId,
        title: 'Inspect leaves for blight',
        description: 'Check lower leaves on rows 1 to 8 and report any spots.',
        due_on: today,
        status: 'problem',
        status_updated_at: now,
        created_at: now,
        updated_at: now,
      },
      {
        id: task3Id,
        farm_id: farmId,
        field_id: field1Id,
        crop_cycle_id: cycle1Id,
        assigned_to: worker2Id,
        title: 'Clear maize stalks',
        description: 'Stack dry stalks along the fence line.',
        due_on: today,
        status: 'done',
        status_updated_at: now,
        created_at: now,
        updated_at: now,
      },
    ],
    activity_logs: [
      {
        id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
        field_id: field2Id,
        crop_cycle_id: cycle2Id,
        task_id: task2Id,
        user_id: workerId,
        type: 'problem',
        note: 'Spotted early leaf curl on 4 plants near the east fence.',
        happened_at: now,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
        field_id: field1Id,
        crop_cycle_id: cycle1Id,
        task_id: null,
        user_id: ownerId,
        type: 'harvest',
        note: 'Harvested 4,200 kg dry maize cobs from North Plot.',
        happened_at: now,
        created_at: now,
        updated_at: now,
      },
    ],
    transactions: [
      {
        id: 'ffffffff-ffff-4fff-8fff-fffffffffff1',
        farm_id: farmId,
        field_id: field1Id,
        crop_cycle_id: cycle1Id,
        type: 'income',
        category: 'Harvest Sale',
        amount_kobo: 95000000, // ₦950,000
        happened_on: '2026-09-12',
        note: 'Sold 42 bags of maize at Zaria market',
        created_at: now,
        updated_at: now,
      },
      {
        id: 'ffffffff-ffff-4fff-8fff-fffffffffff2',
        farm_id: farmId,
        field_id: field1Id,
        crop_cycle_id: cycle1Id,
        type: 'expense',
        category: 'Fertilizer',
        amount_kobo: 18500000, // ₦185,000
        happened_on: '2026-06-03',
        note: '5 bags NPK 15-15-15',
        created_at: now,
        updated_at: now,
      },
      {
        id: 'ffffffff-ffff-4fff-8fff-fffffffffff3',
        farm_id: farmId,
        field_id: field2Id,
        crop_cycle_id: cycle2Id,
        type: 'expense',
        category: 'Seeds',
        amount_kobo: 4800000, // ₦48,000
        happened_on: '2026-10-10',
        note: 'Roma VF tomato seedlings',
        created_at: now,
        updated_at: now,
      },
      {
        id: 'ffffffff-ffff-4fff-8fff-fffffffffff4',
        farm_id: farmId,
        field_id: null,
        crop_cycle_id: null,
        type: 'expense',
        category: 'Transport',
        amount_kobo: 3200000, // ₦32,000
        happened_on: '2026-10-20',
        note: 'Fuel for farm generator & pickup',
        created_at: now,
        updated_at: now,
      },
    ],
  };
}

function loadState(): DemoDbState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as DemoDbState;
  } catch {
    // ignore
  }
  const seed = createSeedState();
  saveState(seed);
  return seed;
}

function saveState(state: DemoDbState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function resetDemoData(): void {
  const seed = createSeedState();
  saveState(seed);
}

type AuthListener = (event: string, session: { user: { id: string; email: string } } | null) => void;
const authListeners = new Set<AuthListener>();

function emitAuth(event: string, userId: string | null, email = '') {
  const session = userId ? { user: { id: userId, email } } : null;
  for (const listener of authListeners) {
    listener(event, session);
  }
}

function getCurrentRecord(state: DemoDbState): DemoUserRecord | null {
  if (!state.currentUserId) return null;
  return state.users.find((u) => u.profile.id === state.currentUserId) ?? null;
}

type QueryFilter = { op: 'eq'; col: string; val: unknown };

class DemoQueryBuilder {
  private table: string;
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private payload: unknown = null;
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } | null = null;
  private filters: QueryFilter[] = [];
  private orderCol: string | null = null;
  private orderAsc = true;
  private singleMode: 'none' | 'single' | 'maybeSingle' = 'none';

  constructor(table: string) {
    this.table = table;
  }

  select(_cols = '*') {
    return this;
  }

  insert(payload: unknown) {
    this.op = 'insert';
    this.payload = payload;
    return this;
  }

  update(payload: unknown) {
    this.op = 'update';
    this.payload = payload;
    return this;
  }

  upsert(payload: unknown, opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = 'upsert';
    this.payload = payload;
    this.upsertOpts = opts ?? null;
    return this;
  }

  delete() {
    this.op = 'delete';
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push({ op: 'eq', col, val });
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orderCol = col;
    this.orderAsc = opts?.ascending !== false;
    return this;
  }

  single() {
    this.singleMode = 'single';
    return this;
  }

  maybeSingle() {
    this.singleMode = 'maybeSingle';
    return this;
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: unknown; error: { message: string; code?: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private async execute(): Promise<{ data: unknown; error: { message: string; code?: string } | null }> {
    const state = loadState();
    const caller = getCurrentRecord(state);
    if (!caller || !caller.profile.active) {
      return { data: null, error: { message: 'Authentication required', code: '42501' } };
    }
    const me = caller.profile;
    const now = new Date().toISOString();

    const applyFilters = <T extends Record<string, unknown>>(rows: T[]): T[] => {
      let out = rows.filter((row) =>
        this.filters.every((f) => row[f.col] === f.val)
      );
      if (this.orderCol) {
        const col = this.orderCol;
        const asc = this.orderAsc;
        out = [...out].sort((a, b) => {
          const av = String(a[col] ?? '');
          const bv = String(b[col] ?? '');
          return asc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      return out;
    };

    const wrapResult = (rows: unknown[]) => {
      if (this.singleMode === 'single') {
        if (rows.length === 0) return { data: null, error: { message: 'Row not found', code: 'PGRST116' } };
        return { data: rows[0], error: null };
      }
      if (this.singleMode === 'maybeSingle') {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null };
    };

    // SELECT
    if (this.op === 'select') {
      if (this.table === 'profiles') {
        const visible = state.users
          .map((u) => u.profile)
          .filter((p) => {
            if (p.id === me.id) return true;
            if (me.role === 'admin') return true;
            if (me.role === 'owner' && p.farm_id === me.farm_id) return true;
            return false;
          });
        return wrapResult(applyFilters(visible as unknown as Record<string, unknown>[]));
      }
      if (this.table === 'farms') {
        const visible = state.farms.filter((f) => f.id === me.farm_id && (me.role === 'owner' || me.role === 'worker'));
        return wrapResult(applyFilters(visible as unknown as Record<string, unknown>[]));
      }
      if (this.table === 'fields') {
        const visible = state.fields.filter((f) => f.farm_id === me.farm_id && (me.role === 'owner' || me.role === 'worker'));
        return wrapResult(applyFilters(visible as unknown as Record<string, unknown>[]));
      }
      if (this.table === 'crop_cycles') {
        const farmFieldIds = new Set(state.fields.filter((f) => f.farm_id === me.farm_id).map((f) => f.id));
        const visible = state.crop_cycles.filter((c) => farmFieldIds.has(c.field_id) && (me.role === 'owner' || me.role === 'worker'));
        return wrapResult(applyFilters(visible as unknown as Record<string, unknown>[]));
      }
      if (this.table === 'tasks') {
        const visible = state.tasks.filter((t) => {
          if (t.farm_id !== me.farm_id) return false;
          if (me.role === 'owner') return true;
          if (me.role === 'worker') return t.assigned_to === me.id;
          return false;
        });
        return wrapResult(applyFilters(visible as unknown as Record<string, unknown>[]));
      }
      if (this.table === 'activity_logs') {
        const farmFieldIds = new Set(state.fields.filter((f) => f.farm_id === me.farm_id).map((f) => f.id));
        const visible = state.activity_logs.filter((l) => farmFieldIds.has(l.field_id) && (me.role === 'owner' || me.role === 'worker'));
        return wrapResult(applyFilters(visible as unknown as Record<string, unknown>[]));
      }
      if (this.table === 'transactions') {
        if (me.role !== 'owner') {
          return { data: null, error: { message: 'Forbidden: owner role required', code: '42501' } };
        }
        const visible = state.transactions.filter((t) => t.farm_id === me.farm_id);
        return wrapResult(applyFilters(visible as unknown as Record<string, unknown>[]));
      }
    }

    // INSERT / UPSERT
    if (this.op === 'insert' || this.op === 'upsert') {
      const row = { ...(this.payload as Record<string, unknown>) };

      if (this.table === 'fields') {
        if (me.role !== 'owner' || row.farm_id !== me.farm_id) {
          return { data: null, error: { message: 'Forbidden', code: '42501' } };
        }
        const created: Field = {
          id: crypto.randomUUID(),
          farm_id: me.farm_id!,
          name: String(row.name),
          size_hectares: Number(row.size_hectares),
          created_at: now,
          updated_at: now,
        };
        state.fields.push(created);
        saveState(state);
        return wrapResult([created]);
      }

      if (this.table === 'crop_cycles') {
        if (me.role !== 'owner') return { data: null, error: { message: 'Forbidden', code: '42501' } };
        const plantedOn = String(row.planted_on);
        const expected = row.expected_harvest_on ? String(row.expected_harvest_on) : null;
        if (!isDateOnOrAfter(expected, plantedOn)) {
          return { data: null, error: { message: 'Expected harvest date cannot be before planting date' } };
        }
        const created: CropCycle = {
          id: crypto.randomUUID(),
          field_id: String(row.field_id),
          crop_name: String(row.crop_name),
          planted_on: plantedOn,
          expected_harvest_on: expected,
          harvested_on: null,
          yield_kg: null,
          status: (row.status as CropCycle['status']) || 'planned',
          created_at: now,
          updated_at: now,
        };
        state.crop_cycles.push(created);
        saveState(state);
        return wrapResult([created]);
      }

      if (this.table === 'tasks') {
        if (me.role !== 'owner' || row.farm_id !== me.farm_id) {
          return { data: null, error: { message: 'Forbidden', code: '42501' } };
        }
        const created: Task = {
          id: crypto.randomUUID(),
          farm_id: me.farm_id!,
          field_id: String(row.field_id),
          crop_cycle_id: row.crop_cycle_id ? String(row.crop_cycle_id) : null,
          assigned_to: String(row.assigned_to),
          title: String(row.title),
          description: String(row.description || ''),
          due_on: String(row.due_on),
          status: (row.status as Task['status']) || 'todo',
          status_updated_at: now,
          created_at: now,
          updated_at: now,
        };
        state.tasks.push(created);
        saveState(state);
        return wrapResult([created]);
      }

      if (this.table === 'activity_logs') {
        if (me.role !== 'owner' && me.role !== 'worker') {
          return { data: null, error: { message: 'Forbidden', code: '42501' } };
        }
        const id = String(row.id || crypto.randomUUID());
        const exists = state.activity_logs.find((l) => l.id === id);
        if (exists && this.upsertOpts?.ignoreDuplicates) {
          return wrapResult([exists]);
        }
        const created: ActivityLog = {
          id,
          field_id: String(row.field_id),
          crop_cycle_id: row.crop_cycle_id ? String(row.crop_cycle_id) : null,
          task_id: row.task_id ? String(row.task_id) : null,
          user_id: me.id,
          type: row.type as ActivityLog['type'],
          note: String(row.note || ''),
          happened_at: String(row.happened_at || now),
          created_at: now,
          updated_at: now,
        };
        state.activity_logs.push(created);
        saveState(state);
        return wrapResult([created]);
      }

      if (this.table === 'transactions') {
        if (me.role !== 'owner' || row.farm_id !== me.farm_id) {
          return { data: null, error: { message: 'Forbidden', code: '42501' } };
        }
        const created: Transaction = {
          id: crypto.randomUUID(),
          farm_id: me.farm_id!,
          field_id: row.field_id ? String(row.field_id) : null,
          crop_cycle_id: row.crop_cycle_id ? String(row.crop_cycle_id) : null,
          type: row.type as Transaction['type'],
          category: String(row.category),
          amount_kobo: Number(row.amount_kobo),
          happened_on: String(row.happened_on),
          note: String(row.note || ''),
          created_at: now,
          updated_at: now,
        };
        state.transactions.push(created);
        saveState(state);
        return wrapResult([created]);
      }
    }

    // UPDATE
    if (this.op === 'update') {
      const patch = this.payload as Record<string, unknown>;
      if (this.table === 'fields') {
        if (me.role !== 'owner') return { data: null, error: { message: 'Forbidden', code: '42501' } };
        const matched = applyFilters(state.fields as unknown as Record<string, unknown>[]) as unknown as Field[];
        for (const f of matched) {
          Object.assign(f, patch, { updated_at: now });
        }
        saveState(state);
        return wrapResult(matched);
      }
      if (this.table === 'crop_cycles') {
        if (me.role !== 'owner') return { data: null, error: { message: 'Forbidden', code: '42501' } };
        const matched = applyFilters(state.crop_cycles as unknown as Record<string, unknown>[]) as unknown as CropCycle[];
        for (const c of matched) {
          if (patch.harvested_on && !isDateOnOrAfter(String(patch.harvested_on), c.planted_on)) {
            return { data: null, error: { message: 'Harvest date cannot be before planting date' } };
          }
          Object.assign(c, patch, { updated_at: now });
        }
        saveState(state);
        return wrapResult(matched);
      }
      if (this.table === 'tasks') {
        const matched = applyFilters(state.tasks as unknown as Record<string, unknown>[]) as unknown as Task[];
        for (const t of matched) {
          if (t.farm_id !== me.farm_id) return { data: null, error: { message: 'Forbidden', code: '42501' } };
          if (me.role === 'worker' && t.assigned_to !== me.id) {
            return { data: null, error: { message: 'Forbidden', code: '42501' } };
          }
          Object.assign(t, patch, { status_updated_at: now, updated_at: now });
        }
        saveState(state);
        return wrapResult(matched);
      }
      if (this.table === 'transactions') {
        if (me.role !== 'owner') return { data: null, error: { message: 'Forbidden', code: '42501' } };
        const matched = applyFilters(state.transactions as unknown as Record<string, unknown>[]) as unknown as Transaction[];
        for (const tx of matched) {
          Object.assign(tx, patch, { updated_at: now });
        }
        saveState(state);
        return wrapResult(matched);
      }
    }

    // DELETE
    if (this.op === 'delete') {
      if (this.table === 'fields') {
        if (me.role !== 'owner') return { data: null, error: { message: 'Forbidden', code: '42501' } };
        const matched = applyFilters(state.fields as unknown as Record<string, unknown>[]) as unknown as Field[];
        for (const f of matched) {
          const hasRecords =
            state.crop_cycles.some((c) => c.field_id === f.id) ||
            state.tasks.some((t) => t.field_id === f.id) ||
            state.activity_logs.some((l) => l.field_id === f.id) ||
            state.transactions.some((tx) => tx.field_id === f.id);
          if (hasRecords) {
            return {
              data: null,
              error: {
                message: 'A field with crop cycles, tasks, logs, or transactions cannot be deleted.',
                code: '23503',
              },
            };
          }
        }
        const ids = new Set(matched.map((m) => m.id));
        state.fields = state.fields.filter((f) => !ids.has(f.id));
        saveState(state);
        return wrapResult(matched);
      }
      if (this.table === 'transactions') {
        if (me.role !== 'owner') return { data: null, error: { message: 'Forbidden', code: '42501' } };
        const matched = applyFilters(state.transactions as unknown as Record<string, unknown>[]) as unknown as Transaction[];
        const ids = new Set(matched.map((m) => m.id));
        state.transactions = state.transactions.filter((tx) => !ids.has(tx.id));
        saveState(state);
        return wrapResult(matched);
      }
    }

    return { data: [], error: null };
  }
}

export const demoSupabaseClient = {
  auth: {
    async getSession() {
      const state = loadState();
      const rec = getCurrentRecord(state);
      if (!rec) return { data: { session: null }, error: null };
      return {
        data: {
          session: {
            user: { id: rec.profile.id, email: phoneToSyntheticEmail(rec.profile.phone) },
          },
        },
        error: null,
      };
    },
    onAuthStateChange(cb: AuthListener) {
      authListeners.add(cb);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              authListeners.delete(cb);
            },
          },
        },
      };
    },
    async signInWithPassword({ email, password }: { email: string; password: string }) {
      const state = loadState();
      const found = state.users.find(
        (u) => phoneToSyntheticEmail(u.profile.phone) === email && u.password === password
      );
      if (!found) {
        return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
      }
      if (!found.profile.active) {
        return { data: { user: null, session: null }, error: { message: 'Your account is disabled.' } };
      }
      state.currentUserId = found.profile.id;
      saveState(state);
      emitAuth('SIGNED_IN', found.profile.id, email);
      return {
        data: {
          user: { id: found.profile.id, email },
          session: { user: { id: found.profile.id, email } },
        },
        error: null,
      };
    },
    async signUp({
      email,
      password,
      options,
    }: {
      email: string;
      password: string;
      options?: { data?: { name?: string; phone?: string } };
    }) {
      const state = loadState();
      const phone = normalizePhone(options?.data?.phone || '');
      if (state.users.some((u) => phoneToSyntheticEmail(u.profile.phone) === email || u.profile.phone === phone)) {
        return { data: { user: null, session: null }, error: { message: 'User already registered' } };
      }
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const newProfile: Profile = {
        id,
        farm_id: null,
        name: (options?.data?.name || 'Farm Owner').trim(),
        phone,
        role: 'owner',
        active: true,
        must_change_password: false,
        created_at: now,
        updated_at: now,
      };
      state.users.push({ profile: newProfile, password });
      state.currentUserId = id;
      saveState(state);
      emitAuth('SIGNED_IN', id, email);
      return {
        data: { user: { id, email }, session: { user: { id, email } } },
        error: null,
      };
    },
    async updateUser({ password }: { password: string }) {
      const state = loadState();
      const rec = getCurrentRecord(state);
      if (!rec) return { data: { user: null }, error: { message: 'Not authenticated' } };
      rec.password = password;
      saveState(state);
      return { data: { user: { id: rec.profile.id } }, error: null };
    },
    async signOut() {
      const state = loadState();
      state.currentUserId = null;
      saveState(state);
      emitAuth('SIGNED_OUT', null);
      return { error: null };
    },
  },
  from(table: string) {
    return new DemoQueryBuilder(table);
  },
  async rpc(fn: string, args: Record<string, unknown> = {}) {
    const state = loadState();
    const rec = getCurrentRecord(state);
    if (!rec || !rec.profile.active) {
      return { data: null, error: { message: 'Authentication required' } };
    }
    const me = rec.profile;
    const now = new Date().toISOString();

    if (fn === 'create_farm_for_owner') {
      if (me.role !== 'owner' || me.farm_id) {
        return { data: null, error: { message: 'Owner already has a farm or invalid role' } };
      }
      const farm: Farm = {
        id: crypto.randomUUID(),
        owner_id: me.id,
        name: String(args.p_name || '').trim(),
        location: String(args.p_location || '').trim(),
        created_at: now,
        updated_at: now,
      };
      state.farms.push(farm);
      me.farm_id = farm.id;
      me.updated_at = now;
      saveState(state);
      return { data: farm, error: null };
    }

    if (fn === 'complete_password_change') {
      me.must_change_password = false;
      me.updated_at = now;
      saveState(state);
      return { data: null, error: null };
    }

    if (fn === 'get_field_reports') {
      if (me.role !== 'owner') {
        return { data: null, error: { message: 'Forbidden: owner role required' } };
      }
      const from = args.p_from ? String(args.p_from) : null;
      const to = args.p_to ? String(args.p_to) : null;
      const farmFields = state.fields.filter((f) => f.farm_id === me.farm_id);

      const rows: FieldReportRow[] = farmFields.map((f) => {
        const yield_kg = state.crop_cycles
          .filter((c) => {
            if (c.field_id !== f.id || c.yield_kg === null) return false;
            const d = c.harvested_on || c.planted_on;
            if (from && d < from) return false;
            if (to && d > to) return false;
            return true;
          })
          .reduce((s, c) => s + Number(c.yield_kg || 0), 0);

        const txs = state.transactions.filter((t) => {
          if (t.farm_id !== me.farm_id || t.field_id !== f.id) return false;
          if (from && t.happened_on < from) return false;
          if (to && t.happened_on > to) return false;
          return true;
        });

        const income_kobo = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount_kobo, 0);
        const expense_kobo = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount_kobo, 0);
        return {
          field_id: f.id,
          field_name: f.name,
          size_hectares: f.size_hectares,
          yield_kg,
          income_kobo,
          expense_kobo,
          profit_kobo: income_kobo - expense_kobo,
        };
      });

      const genTxs = state.transactions.filter((t) => {
        if (t.farm_id !== me.farm_id || t.field_id !== null) return false;
        if (from && t.happened_on < from) return false;
        if (to && t.happened_on > to) return false;
        return true;
      });

      if (genTxs.length > 0) {
        const income_kobo = genTxs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount_kobo, 0);
        const expense_kobo = genTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount_kobo, 0);
        rows.push({
          field_id: null,
          field_name: 'General',
          size_hectares: null,
          yield_kg: 0,
          income_kobo,
          expense_kobo,
          profit_kobo: income_kobo - expense_kobo,
        });
      }

      return { data: rows, error: null };
    }

    return { data: null, error: { message: `Unknown RPC: ${fn}` } };
  },
};

export async function demoInvokeManageUsers<T>(
  body: Record<string, unknown>
): Promise<{ data: T | null; error: { code: string; message: string } | null }> {
  const state = loadState();
  const caller = getCurrentRecord(state);
  if (!caller || !caller.profile.active) {
    return { data: null, error: { code: 'UNAUTHORIZED', message: 'Not authenticated' } };
  }
  const me = caller.profile;
  const action = String(body.action || '');
  const now = new Date().toISOString();

  if (action === 'create_worker') {
    if (me.role !== 'owner' || !me.farm_id) {
      return { data: null, error: { code: 'FORBIDDEN', message: 'Only farm owners can add workers' } };
    }
    const name = String(body.name || '').trim();
    const phone = normalizePhone(String(body.phone || ''));
    const password = String(body.password || '');
    if (!name || phone.replace(/\D/g, '').length < 7 || password.length < 6) {
      return { data: null, error: { code: 'VALIDATION_ERROR', message: 'Valid name, phone, and password required' } };
    }
    if (state.users.some((u) => u.profile.phone === phone)) {
      return { data: null, error: { code: 'PHONE_EXISTS', message: 'A user with this phone number already exists' } };
    }
    const worker: Profile = {
      id: crypto.randomUUID(),
      farm_id: me.farm_id,
      name,
      phone,
      role: 'worker',
      active: true,
      must_change_password: true,
      created_at: now,
      updated_at: now,
    };
    state.users.push({ profile: worker, password });
    saveState(state);
    return { data: { worker } as T, error: null };
  }

  if (action === 'set_worker_active') {
    if (me.role !== 'owner' || !me.farm_id) {
      return { data: null, error: { code: 'FORBIDDEN', message: 'Only farm owners can manage workers' } };
    }
    const target = state.users.find((u) => u.profile.id === body.workerId && u.profile.farm_id === me.farm_id && u.profile.role === 'worker');
    if (!target) return { data: null, error: { code: 'NOT_FOUND', message: 'Worker not found' } };
    target.profile.active = Boolean(body.active);
    target.profile.updated_at = now;
    saveState(state);
    return { data: { worker: target.profile } as T, error: null };
  }

  if (action === 'list_users') {
    if (me.role !== 'admin') return { data: null, error: { code: 'FORBIDDEN', message: 'Admin role required' } };
    const q = String(body.query || '').trim().toLowerCase();
    const farmMap = new Map(state.farms.map((f) => [f.id, f.name]));
    const users = state.users
      .map((u) => ({
        ...u.profile,
        farms: u.profile.farm_id ? { name: farmMap.get(u.profile.farm_id) || 'Farm' } : null,
      }))
      .filter((u) => !q || u.name.toLowerCase().includes(q) || u.phone.toLowerCase().includes(q) || u.role.toLowerCase().includes(q));
    return { data: { users } as T, error: null };
  }

  if (action === 'set_user_active') {
    if (me.role !== 'admin') return { data: null, error: { code: 'FORBIDDEN', message: 'Admin role required' } };
    const target = state.users.find((u) => u.profile.id === body.userId);
    if (!target || target.profile.id === me.id) {
      return { data: null, error: { code: 'VALIDATION_ERROR', message: 'Cannot disable own admin account' } };
    }
    target.profile.active = Boolean(body.active);
    target.profile.updated_at = now;
    saveState(state);
    return { data: { user: target.profile } as T, error: null };
  }

  if (action === 'reset_user_password') {
    if (me.role !== 'admin') return { data: null, error: { code: 'FORBIDDEN', message: 'Admin role required' } };
    const target = state.users.find((u) => u.profile.id === body.userId);
    if (!target) return { data: null, error: { code: 'NOT_FOUND', message: 'User not found' } };
    target.password = String(body.tempPassword || '');
    target.profile.must_change_password = true;
    target.profile.updated_at = now;
    saveState(state);
    return { data: { user: target.profile } as T, error: null };
  }

  return { data: null, error: { code: 'UNKNOWN_ACTION', message: `Unsupported action: ${action}` } };
}
