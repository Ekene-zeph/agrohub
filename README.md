# Agrohub MVP (React + Supabase PWA)

Offline-first farm records for one farm manager. The MVP follows one rule: build the smallest version of each function that a farmer can use for a real week, then learn from that use.

Everything works offline on the phone and syncs when it is back online. Money is in Nigerian Naira (`₦`, stored as whole kobo), and dates use `Africa/Lagos` time.

## What the MVP does

| Function | In the app |
|---|---|
| **Farm profile** | Farm name, location, main crops, and main animals (`/setup` the first time, `/farm` to edit). |
| **Home** | Today's tasks by worker with one-tap Done and Undo. Alerts for harvests due within 14 days, vaccinations due within 7 days or overdue, and low stock. This month's profit. Quick-record buttons for each function. |
| **Crop calendar** | Pick a crop and a planting date; the expected harvest date fills in from typical days to harvest and can be changed. A harvest reminder appears on Home. |
| **Crop care** | A fixed, searchable library of 15 common pests, diseases, and watering or soil problems, by crop or symptom. Static content, so it works offline. |
| **Livestock** | Animals or flocks with an ID, vaccine, and next vaccination date. A daily log for milk (litres) and eggs. |
| **Inputs** | Fertiliser, feed, fuel, and other stock. Log use or add stock; the app shows what is left and alerts at a low-stock level you set. |
| **Money** | Income and expenses with a monthly profit total. Salaries, taxes, and loan payments are expense categories. Profit by field is under `/reports`. |
| **Workers** | Workers are added by name and do not log in. The manager assigns a task with a deadline, marks it done, and sees its status. |

Planned for later (not in the MVP): weather-based advice, field maps, photo-based disease detection, breeding and feed plans, machine costs, loan schedules, tax estimates, and attendance or pay linked to tasks.

## Screens

- `/` — Landing page when signed out; Home (today's tasks and alerts) when signed in
- `/calendar` — Crop calendar
- `/fields`, `/fields/:id` — Fields, crop cycles, harvest and yield, activity logs
- `/tasks`, `/tasks/:id` — Assign tasks to workers, update status, add notes (`/tasks?worker=<id>` shows one worker's tasks)
- `/livestock` — Animals, vaccinations, and the daily milk and egg log
- `/inputs` — Input stock and usage
- `/money` — Monthly income, expenses, and profit
- `/reports` — Profit per field
- `/crop-care` — Crop care library
- `/workers` — Workers by name
- `/setup`, `/farm` — Farm profile
- `/admin` — System admin tools (account search, disable/enable, password reset)

## Demo mode (no Supabase yet)

Without a `.env`, the app runs on a local demo store in the browser (`localStorage` key `agrohub_demo_db_v1`) with sample data for one farm. There is no login page in this mode: **Open Agrohub** on the landing page signs straight in as the demo farm manager. To start over with fresh sample data, clear the site data for the page in the browser.

When `.env` is added, the landing page shows **Create farm account** and **Log in** and the normal `/register` and `/login` pages are used.

## Offline behaviour

- Pages read from Supabase when online and cache the results in IndexedDB (`agrohub-offline-v1`).
- New workers, tasks, plantings, animals, milk and egg logs, inputs, stock changes, task status changes, and activity notes are saved to an outbox when offline. They show **Waiting to sync** and are sent when the connection returns.
- Records use IDs generated on the phone, so retrying a sync never creates duplicates.
- Changes the server rejects are kept (not deleted) so the manager can retry or discard them.

## Stack

- **Frontend / PWA**: React 19, TypeScript, Vite, React Router, `vite-plugin-pwa` (Workbox service worker), `idb` (IndexedDB cache and outbox), Plus Jakarta Sans (self-hosted)
- **Backend / Database**: Supabase Auth, PostgreSQL with Row Level Security (RLS) and RPCs, Supabase Edge Function (`manage-users`, used by the admin tools)

## Supabase setup

1. **Create a Supabase project** and copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

2. **Disable email confirmation** in Supabase Dashboard → *Authentication → Providers → Email*. Agrohub signs in with a phone number that is mapped to an internal `@agrohub.local` address, so there is no inbox to confirm.

3. **Run the SQL migrations, in order**, in the Supabase SQL Editor (or with `supabase db push`):
   - `supabase/migrations/0001_initial_schema.sql` — profiles, farms, fields, crop cycles, tasks, activity logs, transactions, reports
   - `supabase/migrations/0002_agrohub_mvp.sql` — farm profile fields, workers by name, livestock, animal logs, inputs, and stock movements, with manager-only RLS

4. **Deploy the `manage-users` Edge Function** (needed for the admin tools):
   ```bash
   supabase functions deploy manage-users
   ```
   Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to the function automatically.

5. **Seed the system admin account**:
   ```bash
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ADMIN_PHONE=+2348000000001 ADMIN_PASSWORD=YourStrongPassword node supabase/scripts/seed-admin.mjs
   ```

## Testing with farmers

The MVP is meant to be tested before more is built:

1. Give it to 5 to 10 farmers for two weeks.
2. Measure which functions they open most, what they abandon, and where they get stuck.
3. Ask what they were missing, then decide what to build next.

## Local development

```bash
npm install
npm run dev
npm test
npm run build
```
