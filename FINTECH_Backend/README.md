# Fintech CRM API

Multi-tenant backend for an insurance broker CRM. Access is granted through permission records and a scope (`own`, `assigned`, `team`, `organization`, or `platform`). Routes check those grants. They do not branch on role names.

A person can hold more than one organization role. Effective access is the union of those grants, keeping the wider record scope. Field allowlists still apply when every granting role restricts that resource. Hiding a button in the frontend is not the security boundary.

Money is stored as integer paise. Customer premium payments and agency commission are separate records.

## Roles

| Key | Who |
| --- | --- |
| `super_admin` | Platform owner. Organizations, subscriptions, integrations, health, and audit. No customer document access. |
| `org_admin` | Agency administrator. |
| `sales_manager` | Team lead pipeline, assignment, and targets. |
| `insurance_agent` | Own leads, quotations, proposals, and renewals. |
| `policy_operations` | Document checks and insurer issuance tracking. |
| `claims_officer` | Claims queue. Policy and claim files open only for claims assigned to that officer. |
| `finance_executive` | Premium, refunds, reconciliation, and commission. |
| `customer_support` | Service tickets, with a reduced field set for customers, policies, claims, and payments. |
| `customer` | Policyholder portal for that customer's own records. |

`documents.privileged_access` is not granted to any role. It can only be added outside role settings, and each use requires a reason and an audit entry.

## Run locally

```bash
docker compose up -d
cp .env.example .env
npm install
npx prisma db push
npm run db:seed
npm run dev
```

The API listens on `0.0.0.0:$PORT` (default `3000`). Health check: `GET /health`.

Demo password comes from `SEED_PASSWORD`. Demo accounts:

- `platform@fintech.local`
- `admin@demo.local`
- `manager@demo.local`
- `agent@demo.local`
- `ops@demo.local`
- `claims@demo.local`
- `finance@demo.local`
- `support@demo.local`
- `multi@demo.local` (agent and policy operations)
- `customer@demo.local` (policyholder portal)

`POST /api/v1/auth/login` returns a bearer token. `GET /api/v1/auth/me` returns roles, grants, and field allowlists for the current user.

## Main routes

- Platform: `/api/v1/organizations`, `/api/v1/platform/health`, `/api/v1/platform/integrations`, `/api/v1/platform/audit`
- Directory: `/api/v1/users`, `/api/v1/roles`, `/api/v1/teams`, `/api/v1/products`
- Sales: `/api/v1/leads`, `/api/v1/customers`, `/api/v1/quotations`
- Issuance: `/api/v1/proposals`, `/api/v1/proposals/:id/status`, `/api/v1/policies`
- Claims: `/api/v1/claims`, `/api/v1/claims/:id/status`
- Finance: `/api/v1/payments`, `/api/v1/refunds`, `/api/v1/commissions`
- Service: `/api/v1/tickets`
- Dashboards and reports: `/api/v1/dashboard`, `/api/v1/reports/sales|operations|claims|financial|service`
- Portal: `/api/v1/portal/policies`, `/api/v1/portal/claims`, `/api/v1/portal/tickets`, `/api/v1/portal/documents`

Proposal statuses: `submitted → document_verification → insurer_review → additional_information_required → approved / rejected → policy_issued`.

Claim statuses: `initiated → documents_pending → submitted_to_insurer → under_review → approved / rejected → settled / closed`.

Document bytes belong in object storage. The API stores a storage key and returns it only after the permission and record-scope check. The local disk is not used for uploads.
