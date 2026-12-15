# Stratum Cloud — Technical Architecture, AI/ML & Operations Guide

## 1. System Architecture Overview
Stratum Cloud is a multi-tenant AI Cloud Services & Token Commerce operating platform structured into cleanly decoupled layers:
- **Presentation Layer (`src/`)**: React 19 + TypeScript + Tailwind CSS v4 + Recharts SPA organized into 16 internal enterprise modules plus an isolated Customer Portal.
- **API Gateway & Control Plane (`server.ts`, `server/routes/api.ts`)**: Express REST API enforcing Bearer session authentication (`scrypt` + HMAC-SHA256), 13-role RBAC permissions, and tenant-scoped isolation.
- **Deterministic Financial & Risk Engines (`server/services/`)**:
  - `billing.ts`: Idempotent metered usage ingestion (`idempotency_key` unique index), contract discount calculation, prepaid wallet deduction, and deterministic invoice generation.
  - `forecasting.ts`: Adaptive statistical + gradient-boosted feature regression ensemble producing 24h, 7d, 30d, 90d, and 12m token/revenue/GPU forecasts with 95% confidence bounds and capacity recommendations.
  - `churn.ts`: Weighted behavioral health scorer (0–100) and churn probability classifier across consumption deltas, invoice arrears, API errors, and product adoption.
  - `fraud.ts`: Real-time Z-score & multi-feature outlier detector with policy-gated key throttling, suspension, revocation, and emergency rollback.
- **LLM Provider Abstraction & RAG (`server/services/llmProvider.ts`)**: Exposes `LlmProviderAdapter` (active `@google/genai` Interactions API adapter with `gemini-4-hydrogen`), deterministic BM25/TF-IDF knowledge retrieval, and strict tenant-scoped account data injection.
- **Relational Persistence (`server/db/`)**: Normalized SQLite WAL database (`001_initial.sql`) with foreign keys, constraints, and audit logs.

## 2. Core Security & Governance Controls
- **Zero Plaintext Secrets**: API keys (`sk_strat_...`) are hashed via SHA-256; plaintext secrets are returned once at creation/rotation.
- **In-Memory Session Tokens**: Session tokens are held strictly in JS memory (`Authorization: Bearer`) and never written to `localStorage`.
- **Governance Gates**: AI pricing recommendations never auto-publish without CFO/Commercial approval and a 20% gross margin floor check; disruptive fraud mitigations support one-click emergency rollback and immutable audit trails.
- **Tenant Isolation**: Customer-scoped tokens enforce `req.auth.customerId` server-side across portal, billing, key, and RAG support routes.

## 3. API Endpoint Reference
- `GET /api/auth/status`, `POST /api/auth/claim-admin`, `POST /api/auth/login`, `POST /api/auth/register-customer`
- `GET /api/executive/dashboard`
- `GET/POST /api/customers`, `GET /api/customers/:id`
- `GET/POST/PATCH /api/models`, `GET/POST /api/products`
- `GET /api/pricing/overview`, `POST /api/pricing/recommendations/generate`, `POST /api/pricing/recommendations/:id/action`
- `GET/POST /api/keys`, `POST /api/keys/:id/rotate`, `PATCH /api/keys/:id`
- `POST /api/usage/ingest`, `POST /api/gateway/playground`
- `GET /api/billing/overview`, `POST /api/billing/invoices/generate`, `POST /api/billing/invoices/:id/pay`, `POST /api/billing/credits/purchase`, `POST /api/subscriptions/change`
- `GET /api/forecasts`, `POST /api/forecasts/recommendations/:id/action`
- `GET /api/churn`, `POST /api/churn/:customerId/draft-retention`, `POST /api/churn/:customerId/approve-retention`
- `GET /api/fraud/overview`, `POST /api/fraud/simulate`, `POST /api/fraud/alerts/:id/action`, `POST /api/fraud/alerts/:id/investigate`
- `GET /api/infrastructure`, `POST /api/infrastructure/clusters`
- `POST /api/agents/commercial-ops`, `POST /api/agents/support`, `POST /api/agents/feedback`
- `GET /api/portal/overview`, `GET /api/reports/data`, `GET /api/admin/overview`, `GET /api/admin/backup`, `POST /api/admin/resilience-check`

## 4. Operations, Testing & Deployment
- Run automated tests: `npm test`
- Type-check & production build: `npm run lint && npm run build`
- Start production server: `npm run start` or `docker compose up --build`
