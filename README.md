# FarmWise MVP (React + Supabase PWA)

Offline-first Smart Farm Management System for small-to-medium crop farmers: plan seasons, assign tasks, log field activity offline, and track income, expenses, and profit per field in Nigerian Naira (`₦`, stored as whole kobo) and `Africa/Lagos` time.

## Stack

- **Frontend / PWA**: React 19, TypeScript, Vite, React Router, `vite-plugin-pwa` (Workbox service worker), `idb` (IndexedDB offline cache & outbox)
- **Backend / Database**: Supabase Auth, PostgreSQL with Row Level Security (RLS) & RPCs, Supabase Edge Function (`manage-users`)

## Screens & Roles

- `/register`, `/login` — Owner self-registration and phone/password sign-in
- `/setup` — Owner creates their farm (`name`, `location`)
- `/change-password` — Forced password change for workers / admin-reset accounts
- `/` — Dashboard (Owner: open tasks, active crops, season profit; Worker: today's tasks with quick Done/Problem actions)
- `/fields`, `/fields/:id` — Fields, crop cycles (planting, expected harvest, harvest & yield kg), and offline-capable activity logs
- `/tasks`, `/tasks/:id` — Assign tasks (Owner), view assigned tasks & update status/notes offline (Owner & Worker)
- `/money` — Owner-only income & expense ledger (in Naira, stored as kobo; unlinked entries show as `General`)
- `/reports` — Owner-only production & profit report per field + `General`
- `/workers` — Owner-only worker account creation and deactivation
- `/admin` — System admin account search, disable/enable, and password reset

## Supabase Setup

1. **Create a Supabase project** and copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

2. **Disable email confirmation** in Supabase Dashboard → *Authentication → Providers → Email* (since FarmWise uses phone numbers mapped deterministically for instant sign-in without email inbox verification).

3. **Run the SQL migration**:
   Apply `supabase/migrations/0001_initial_schema.sql` in the Supabase SQL Editor (or via `supabase db push`).

4. **Deploy the `manage-users` Edge Function**:
   ```bash
   supabase functions deploy manage-users
   ```
   (Ensure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are available in the function runtime, which Supabase provides automatically.)

5. **Seed the System Admin account**:
   ```bash
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ADMIN_PHONE=+2348000000001 ADMIN_PASSWORD=YourStrongPassword node supabase/scripts/seed-admin.mjs
   ```

## Local Development & Verification

```bash
npm install
npm run dev
npm test
npm run build
```
