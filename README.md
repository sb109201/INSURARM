# INSURARM

Insurance broker CRM. The desk covers leads, quotations, proposals, policies, premiums, renewals, claims, tickets, and the team.

| Folder | What it is |
| --- | --- |
| `FINTECH_Frontend` | Pyro, the desk you open in the browser |
| `FINTECH_Backend` | API and Postgres database |

The desk keeps its sample book in the browser. The API runs on its own.

## Frontend

```bash
cd FINTECH_Frontend
npm install
npm run dev
```

Open http://127.0.0.1:5173/ and sign in by role.

## Backend

Postgres comes from Docker.

```bash
cd FINTECH_Backend
docker compose up -d
cp .env.example .env
npm install
npx prisma db push
npm run db:seed
npm run dev
```

The API listens on http://127.0.0.1:3000. Check it with `GET /health`.

Leave `.env` on your machine. Commit `.env.example` only. Demo accounts and routes are listed in `FINTECH_Backend/README.md`.
