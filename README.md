# Zofo-New (NAFA Style · PostgreSQL Edition)

A clean, production-structured GST billing, inventory, and accounting web application modeled on the NAFA / Zofo-Books visual layout and workflow, backed by **PostgreSQL** and real session authentication.

## Stack
- **Frontend:** React 19 + Vite + Lucide Icons (`src/`)
- **Backend:** Node.js + Express 5 + Zod validation (`server/`)
- **Database:** PostgreSQL (`server/db/migrations/001_init.sql`)

## Quick Start
1. Copy `.env.example` to `.env` and set `DATABASE_URL` (local PostgreSQL, `docker compose up -d`, Supabase, Neon, or Railway).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run database migrations (optional — also runs automatically when the server starts):
   ```bash
   npm run db:migrate
   ```
4. Start backend & frontend in two terminals (or build and run `npm start`):
   ```bash
   npm run dev:server
   npm run dev:client
   ```
5. Deploy anywhere:
   - **Railway / Render / VPS:** Run `npm run build` then `npm start` with `DATABASE_URL` configured.
   - **Frontend + API:** Build `dist/` with `npm run build` and point `DATABASE_URL` to Supabase/Neon/Railway Postgres.
