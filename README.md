# Gatekeeper

Gatekeeper is an API-first, multi-tenant authorization control plane for production SaaS systems. It combines Better Auth organization context, raw Rego policy authoring, Open Policy Agent (OPA) evaluation, service-client tokens, decision logging, and a demo-ready operator console.

The product is built on a TypeScript Turborepo with a Hono API, Next.js App Router web app, Drizzle/PostgreSQL data layer, Redis/BullMQ background work, and a local observability stack.

> Note: some package names still use the internal `@acme/*` workspace namespace. The product name and user-facing app are Gatekeeper.

## Product Surface

| Area                   | What it does                                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Gatekeeper Overview    | Public product overview with OPA status, decision flow, and links to the console/API docs.                                       |
| Access Control Console | Protected owner/admin UI at `/access-control`.                                                                                   |
| Policy Registry        | Create and search policies by resource type/action. Known Gatekeeper targets are selectable, with custom values still supported. |
| Policy Detail          | Inspect Rego source, create draft versions, publish active versions, and rollback.                                               |
| Decision Lab           | Build normalized authorization requests and evaluate allow/deny decisions through Gatekeeper/OPA.                                |
| Service Clients        | Create machine-to-machine tokens, show plaintext once, list token prefixes, and revoke clients.                                  |
| API Docs               | Generated OpenAPI docs at `/api/v1/docs`.                                                                                        |

## Key Capabilities

- Multi-tenant policy management scoped by organization.
- One active policy per organization, `resourceType`, and `action`.
- Raw Rego policy versions with draft, published, archived, and failed lifecycle states.
- OPA sidecar integration with bundle polling.
- Authenticated OPA bundle endpoint protected by `OPA_BUNDLE_TOKEN`.
- Generic decision API for service-to-service authorization.
- Service-client tokens hashed with SHA-256 and revealed only once.
- Baseline policies for existing sensitive routes, with deny-by-default for unknown generic actions.
- Decision logs, audit lifecycle events, metrics, and Grafana-ready observability.

## Tech Stack

| Layer           | Technology                                                               |
| --------------- | ------------------------------------------------------------------------ |
| Frontend        | Next.js 16 App Router, Tailwind CSS, shadcn/base-luma UI, TanStack Query |
| API             | Hono on Node.js, Zod validation, OpenAPI docs                            |
| Auth            | Better Auth with email/password, organizations, RBAC, invitations        |
| Policy Engine   | Open Policy Agent, Rego, bundle distribution                             |
| Database        | PostgreSQL with Drizzle ORM                                              |
| Background Jobs | Redis and BullMQ                                                         |
| Observability   | Prometheus, Grafana, Loki, Tempo, OpenTelemetry                          |
| Tooling         | Turborepo, pnpm, ESLint, Prettier, Vitest, Playwright                    |

## Architecture

```mermaid
graph TB
    Browser["Browser"] --> Web["apps/web · Next.js"]
    Browser --> API["apps/api · Hono"]

    Web --> AuthRoute["Better Auth /api/auth/*"]
    Web --> Proxy["/api/v1 proxy"]
    Web --> Console["/access-control console"]

    Proxy --> API
    AuthRoute --> Auth["@acme/auth"]
    API --> Auth
    API --> PolicyService["Policy Service"]
    PolicyService --> DB["@acme/db · PostgreSQL"]
    PolicyService --> OPA["OPA sidecar :8181"]
    OPA --> Bundle["GET /api/v1/opa/bundles/latest"]
    Bundle --> PolicyService

    API --> Metrics["/metrics"]
    API --> Jobs["@acme/jobs · BullMQ"]
    Jobs --> Redis["Redis"]
    Metrics --> Prometheus["Prometheus"]
    API --> Loki["Loki"]
    API --> Tempo["Tempo"]
    Prometheus --> Grafana["Grafana"]
    Loki --> Grafana
    Tempo --> Grafana
```

## Request Flow

### Human operator

```text
Browser -> Next.js page -> Better Auth session -> Gatekeeper console
        -> /api/v1/policies, /api/v1/access-clients, /api/v1/decisions
        -> Hono API -> Policy service -> PostgreSQL / OPA
```

### Service client

```text
Backend service -> POST /api/v1/decisions
                -> Authorization: Bearer gk_live_...
                -> Gatekeeper validates token hash
                -> OPA evaluates normalized input
                -> allow/deny response + decision log
```

### OPA bundle polling

```text
OPA -> GET /api/v1/opa/bundles/latest
    -> Authorization: Bearer OPA_BUNDLE_TOKEN
    -> versioned gzip bundle with active Rego modules + routing metadata
```

## Workspace Layout

```text
apps/
  api/       Hono API, policy routes, OPA bundle endpoint, workers
  web/       Next.js app, Gatekeeper overview, access-control console
  web-e2e/   Playwright smoke tests

packages/
  auth/          Better Auth server/client support and RBAC helpers
  config/        Zod-based environment parsing
  db/            Drizzle schema, migrations, repositories
  jobs/          BullMQ queue definitions and domain events
  logger/        Pino structured logging
  observability/ OpenTelemetry helpers
  shared/        DTOs, contracts, response envelopes
  ui/            Shared React UI primitives

infra/
  opa/             OPA runtime configuration
  observability/   Grafana, Prometheus, Loki, Tempo, OTel config
```

## Quick Start

### Prerequisites

- Node.js 22+
- pnpm 10+
- Docker Desktop or Docker Engine with Compose

### 1. Install dependencies

```bash
pnpm install
```

### 2. Create local env files

```bash
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Set the same `BETTER_AUTH_SECRET` in `apps/api/.env` and `apps/web/.env`.

For OPA bundle polling, `OPA_BUNDLE_TOKEN` must match in:

- root `.env` because Docker Compose reads it for the OPA container
- `apps/api/.env` because the API validates bundle requests

Example:

```env
OPA_BUNDLE_TOKEN=replace-with-a-long-random-token
```

### 3. Start infrastructure

For the full local stack:

```bash
docker compose up -d
```

For only the required app dependencies:

```bash
docker compose up -d postgres redis opa
```

### 4. Apply database migrations

```bash
pnpm db:migrate
```

### 5. Start the app

In separate terminals:

```bash
pnpm --filter @acme/api dev
pnpm --filter @acme/web dev
```

Or start the whole workspace:

```bash
pnpm dev
```

## Local URLs

| Service                | URL                                  |
| ---------------------- | ------------------------------------ |
| Web app                | http://localhost:3000                |
| Access Control Console | http://localhost:3000/access-control |
| API                    | http://localhost:3001                |
| API docs               | http://localhost:3000/api/v1/docs    |
| API health             | http://localhost:3001/api/v1/health  |
| OPA health             | http://localhost:8181/health         |
| Prometheus             | http://localhost:9090                |
| Grafana                | http://localhost:3002                |

Grafana defaults to `admin` / `admin` unless changed in `.env`.

## Demo Walkthrough

1. Open `http://localhost:3000`.
2. Sign up or sign in.
3. Create/select a workspace.
4. Open `http://localhost:3000/access-control`.
5. In **Policy Registry**, create a policy using a known resource/action or choose `Custom`.
6. In **Policy Detail**, publish the draft version.
7. Wait for OPA bundle polling. The default is `OPA_BUNDLE_POLL_SECONDS=30`.
8. In **Decision Lab**, select a protected path and run a decision.
9. In **Service Clients**, create a client token and copy the plaintext token immediately.
10. Call `POST /api/v1/decisions` from a service using that bearer token.

## Service Client Example

Service-client tokens are for machine-to-machine authorization checks. Store the plaintext token securely when it is created; Gatekeeper only stores the hash and will not show the token again.

```powershell
$token = "PASTE_SERVICE_CLIENT_TOKEN_HERE"

$body = @{
  organizationId = "YOUR_ORGANIZATION_ID"
  subject = @{
    id = "user_123"
    role = "admin"
    email = "admin@example.com"
    attributes = @{
      department = "security"
      clearance = "high"
    }
  }
  resource = @{
    type = "gatekeeper.audit_logs"
    id = "audit_123"
    ownerId = $null
    attributes = @{
      sensitivity = "restricted"
    }
  }
  action = "read"
  context = @{
    requestId = "demo-request-1"
    timestamp = (Get-Date).ToUniversalTime().ToString("o")
    ipAddress = "127.0.0.1"
    userAgent = "orders-api"
    method = "GET"
    path = "/api/v1/audit-logs"
    attributes = @{}
  }
} | ConvertTo-Json -Depth 10

Invoke-RestMethod `
  -Uri "http://localhost:3001/api/v1/decisions" `
  -Method POST `
  -Headers @{ Authorization = "Bearer $token" } `
  -ContentType "application/json" `
  -Body $body
```

Response:

```json
{
  "success": true,
  "data": {
    "allowed": true,
    "reason": "Owners and security admins may read audit logs",
    "decisionId": "00000000-0000-0000-0000-000000000000",
    "policyId": "00000000-0000-0000-0000-000000000000",
    "policyVersionId": "00000000-0000-0000-0000-000000000000",
    "evaluatedAt": "2026-04-30T00:00:00.000Z",
    "opaLatencyMs": 3.2
  }
}
```

## Main API Endpoints

| Method   | Path                                                     | Purpose                                    |
| -------- | -------------------------------------------------------- | ------------------------------------------ |
| `GET`    | `/api/v1/policies`                                       | List policies for the active organization  |
| `POST`   | `/api/v1/policies`                                       | Create a policy and first draft version    |
| `GET`    | `/api/v1/policies/:policyId`                             | Read policy detail and version history     |
| `POST`   | `/api/v1/policies/:policyId/versions`                    | Create a draft version                     |
| `POST`   | `/api/v1/policies/:policyId/versions/:versionId/publish` | Publish a version into the OPA bundle      |
| `POST`   | `/api/v1/policies/:policyId/rollback`                    | Roll back to the previous archived version |
| `GET`    | `/api/v1/access-clients`                                 | List service clients                       |
| `POST`   | `/api/v1/access-clients`                                 | Create a service-client token              |
| `DELETE` | `/api/v1/access-clients/:clientId`                       | Revoke a service client                    |
| `POST`   | `/api/v1/decisions`                                      | Evaluate an authorization decision         |
| `GET`    | `/api/v1/opa/bundles/latest`                             | OPA-only bundle download endpoint          |

## Protected Built-In Targets

The demo console exposes these as select options:

| Resource type            | Action   | Typical path                          |
| ------------------------ | -------- | ------------------------------------- |
| `gatekeeper.members`     | `read`   | `GET /api/v1/users`                   |
| `gatekeeper.audit_logs`  | `read`   | `GET /api/v1/audit-logs`              |
| `gatekeeper.invitations` | `create` | `POST /api/v1/invitations`            |
| `gatekeeper.webhooks`    | `manage` | `GET /api/v1/webhooks`                |
| `gatekeeper.webhooks`    | `manage` | `POST /api/v1/webhooks`               |
| `gatekeeper.webhooks`    | `manage` | `DELETE /api/v1/webhooks/:endpointId` |

## Common Commands

```bash
pnpm dev              # start all workspace dev tasks
pnpm build            # production build
pnpm lint             # ESLint across the workspace
pnpm typecheck        # TypeScript checks
pnpm test             # Vitest tests, excluding e2e
pnpm test:e2e         # Playwright smoke tests
pnpm format           # Prettier write
pnpm db:generate      # generate Drizzle migration files
pnpm db:migrate       # apply migrations
pnpm db:studio        # open Drizzle Studio
```

## Verification Checklist

Run the full automated gate:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
```

Then manually verify:

- `/` renders the Gatekeeper overview.
- `/access-control` requires authentication.
- Owner/admin users can create policies and service clients.
- Member users see a forbidden guidance state.
- Publishing a policy updates the active version.
- Decision Lab returns allow/deny, reason, decision id, policy version, and OPA latency.
- OPA health is visible in the console and `/api/v1/health`.
- API docs render as `Gatekeeper API`.

## Troubleshooting

### OPA is degraded or decisions fail

- Confirm OPA is running: `docker compose ps opa`.
- Confirm API is running on port `3001`.
- Confirm root `.env` and `apps/api/.env` use the same `OPA_BUNDLE_TOKEN`.
- Wait for `OPA_BUNDLE_POLL_SECONDS` after publishing a policy.
- Check OPA health: `http://localhost:8181/health?bundles`.

### Bundle endpoint returns 401

The bundle endpoint is intentionally protected. OPA must send:

```http
Authorization: Bearer <OPA_BUNDLE_TOKEN>
```

### Next.js warns about non-standard `NODE_ENV`

For local development, use `NODE_ENV=development` or omit `NODE_ENV` from local `.env` files.

### Service client token is lost

Create a new service client and revoke the old one. Gatekeeper stores only token hashes and cannot recover plaintext tokens.

## Documentation

| Document                                                          | Description                                           |
| ----------------------------------------------------------------- | ----------------------------------------------------- |
| [Architecture](docs/architecture.md)                              | Package responsibilities, data flow, design decisions |
| [Interview Readiness Plan](docs/interview-readiness-plan.md)      | Study order, demo script, and interview preparation   |
| [Interview Revision Notes](docs/interview-revision-notes.md)      | Concepts, flows, code map, and answer templates       |
| [Getting Started](docs/getting-started.md)                        | Full local setup details                              |
| [Packages Reference](docs/packages.md)                            | Workspace package responsibilities                    |
| [Observability](docs/observability.md)                            | Grafana, Prometheus, Loki, Tempo usage                |
| [Secrets Management](docs/operations/secrets-management.md)       | Secret classes and rotation guidance                  |
| [Database Environments](docs/operations/database-environments.md) | Local, staging, production database strategy          |
| [Async Platform](docs/operations/async-platform.md)               | BullMQ queues and worker behavior                     |

## License

MIT
