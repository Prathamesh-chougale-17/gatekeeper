# Interview Revision Notes

Use this as a fast notebook before interviews. It is intentionally direct and
project-specific.

## Fast Pitch

### 30 Seconds

Gatekeeper is a multi-tenant authorization control plane for SaaS systems.
Organization admins manage Rego policies in a web console; the system publishes
those policies to Open Policy Agent, exposes a decision API for services, and
records audit/decision logs so access decisions are explainable.

### 90 Seconds

Gatekeeper separates authentication from authorization. Better Auth handles
users, sessions, organizations, members, and invitations. Gatekeeper handles
policy decisions. The API is built with Hono, the UI is Next.js, shared Zod
contracts keep request/response types consistent, and Drizzle/Postgres stores
policies, versions, service clients, bundles, and decision logs. When an admin
publishes a policy, the API builds an OPA bundle containing baseline Rego,
routing Rego, and active policy modules. OPA polls the protected bundle endpoint.
When a service calls `/api/v1/decisions`, the API validates the caller, sends
normalized input to OPA, logs the result, and returns allow/deny.

## Core Vocabulary

### Authentication

Authentication means proving identity: "Who are you?" In this project, Better
Auth manages users, sessions, organizations, and invitations.

Code:

- `packages/auth/src/server.ts`
- `packages/auth/src/session.ts`
- `apps/api/src/middleware/auth-context.ts`

### Authorization

Authorization means deciding whether an identity can perform an action on a
resource: "Can you do this?" In this project, authorization is handled by
Gatekeeper policies and OPA decisions.

Code:

- `apps/api/src/middleware/policy-enforcement.ts`
- `apps/api/src/services/policy-service.ts`
- `apps/api/src/lib/opa-client.ts`

### RBAC

Role-Based Access Control. Decisions are based mainly on roles such as `owner`,
`admin`, or `member`.

Example:

```rego
allow if input.subject.role == "admin"
```

In Gatekeeper, baseline rules use RBAC for built-in resources.

### ABAC

Attribute-Based Access Control. Decisions use attributes about the subject,
resource, or request context.

Example:

```rego
allow if {
  input.subject.role == "admin"
  input.subject.attributes["department"] == "security"
  input.resource.attributes["sensitivity"] == "restricted"
}
```

Gatekeeper supports ABAC because the decision input contains:

- `subject.attributes`
- `resource.attributes`
- `context.attributes`

### PBAC

Policy-Based Access Control. Decisions are controlled by policies instead of
hardcoded route checks. OPA/Rego make this possible in Gatekeeper.

### OPA

OPA means Open Policy Agent. It is a policy engine. Node.js does not execute
Rego directly. The Hono API sends JSON input to OPA, and OPA returns a JSON
decision.

Project OPA URL pattern:

```text
POST {OPA_URL}/v1/data/{OPA_DECISION_PATH}
```

Code:

- `apps/api/src/lib/opa-client.ts`
- `infra/opa/config.yml`
- `docker-compose.yml`

### Rego

Rego is OPA's policy language. A Rego module declares a package and rules. In
Gatekeeper, every custom policy must:

- Declare a package starting with `gatekeeper.policies.`
- Define an `allow` rule.

Example:

```rego
package gatekeeper.policies.audit_readers
import rego.v1

default allow := false

allow if {
  input.resource.type == "gatekeeper.audit_logs"
  input.action == "read"
  input.subject.role == "admin"
}

reason := "Admins may read audit logs" if allow
reason := "Only admins may read audit logs" if not allow
```

### PDP, PEP, PIP

These terms come up in authorization interviews.

- PDP: Policy Decision Point. The component that decides allow/deny. Here, OPA
  is the PDP.
- PEP: Policy Enforcement Point. The component that enforces the decision. Here,
  Hono route middleware such as `enforcePolicy` is the PEP.
- PIP: Policy Information Point. A source of attributes/data used for decisions.
  Here, request input, auth context, and database-backed resource metadata can
  act as PIPs.

### OPA Bundle

An OPA bundle is a packaged archive of Rego/data files. Gatekeeper generates a
gzip tar bundle containing:

- `.manifest`
- `data.json`
- `gatekeeper/baseline.rego`
- `gatekeeper/authz.rego`
- active policy modules like `gatekeeper/policies/audit_readers.rego`

Code:

- `apps/api/src/lib/opa-bundle.ts`
- `apps/api/src/routes/v1/policies.ts`
- `infra/opa/config.yml`

### Default Deny

Default deny means access is denied unless a rule explicitly allows it. This is
important because authorization systems should fail closed.

In Gatekeeper:

- Guided policies generate `default allow := false`.
- Routing Rego defaults to `allow := false`.
- If OPA is unavailable, the API returns `503` instead of allowing access.

### Service Client

A service client is a machine-to-machine identity. Backend services use a bearer
token to call `/api/v1/decisions`.

Security details:

- Tokens start with `gk_live_`.
- Plaintext token is returned only once.
- Database stores SHA-256 hash, not plaintext.
- A short token prefix is stored for display.
- Revoked clients cannot be used.

Code:

- `apps/api/src/lib/access-clients.ts`
- `apps/api/src/services/policy-service.ts`
- `packages/db/src/schema/policies.ts`

## Architecture Map

```mermaid
flowchart TB
    Browser["Browser / Operator"] --> Web["apps/web Next.js"]
    Web --> ApiProxy["/api/v1 proxy"]
    ApiProxy --> Api["apps/api Hono"]
    Api --> Auth["packages/auth Better Auth"]
    Api --> Shared["packages/shared Zod contracts"]
    Api --> Db["packages/db Drizzle/Postgres"]
    Api --> Jobs["packages/jobs BullMQ/Redis"]
    Api --> Opa["OPA sidecar"]
    Opa --> Bundle["GET /api/v1/opa/bundles/latest"]
    Bundle --> Api
    Api --> Metrics["/metrics Prometheus"]
    Api --> Logs["Pino/Loki"]
    Api --> Traces["OpenTelemetry/Tempo"]
```

## Package Responsibilities

| Area                     | Responsibility                                              |
| ------------------------ | ----------------------------------------------------------- |
| `apps/web`               | Next.js UI, auth route handler, API proxy, operator console |
| `apps/api`               | Hono API, route validation, policy service, OPA integration |
| `apps/web-e2e`           | Playwright smoke tests                                      |
| `packages/auth`          | Better Auth config, session resolution, role helpers        |
| `packages/config`        | Zod-validated environment loading                           |
| `packages/db`            | Drizzle schema, repositories, migrations                    |
| `packages/jobs`          | BullMQ queues, domain-event fanout                          |
| `packages/logger`        | Pino logger and optional Loki transport                     |
| `packages/observability` | OpenTelemetry bootstrap/helpers                             |
| `packages/shared`        | DTO schemas, TypeScript types, policy builder               |
| `packages/ui`            | Shared shadcn/Tailwind UI primitives                        |

## Important Data Model

### `access_policies`

Stores the logical policy target:

- `organizationId`
- `name`
- `resourceType`
- `action`
- `activeVersionId`

Important constraint:

- One policy per organization/resource/action.

### `access_policy_versions`

Stores versioned Rego source:

- `version`
- `status`: `draft`, `published`, `archived`, `failed`
- `packageName`
- `regoSource`
- `publishedAt`

### `access_policy_bundles`

Stores bundle metadata:

- `bundleVersion`
- `checksum`
- `etag`
- `active`

### `access_clients`

Stores service-client metadata:

- `tokenHash`
- `tokenPrefix`
- `lastUsedAt`
- `revokedAt`

### `access_decision_logs`

Stores every decision:

- normalized input
- allowed/denied result
- reason
- policy/version IDs
- OPA decision ID
- latency
- evaluation errors

## Critical Flows

### Human User Protected Route

Example: `GET /api/v1/audit-logs`

```text
Browser sends cookie
  -> Hono request enters API
  -> hydrate/require auth context
  -> Better Auth resolves user, active organization, role
  -> enforcePolicy builds normalized decision input
  -> PolicyService calls OPA
  -> allow means route continues
  -> deny means API returns 403 with decision ID
```

Key files:

- `apps/api/src/routes/v1/users.ts`
- `apps/api/src/middleware/auth-context.ts`
- `apps/api/src/middleware/policy-enforcement.ts`
- `apps/api/src/services/policy-service.ts`

### Service Client Decision

Example: `POST /api/v1/decisions`

```text
Backend service sends Authorization: Bearer gk_live_...
  -> API parses bearer token
  -> token is SHA-256 hashed
  -> repository looks up non-revoked access client by hash
  -> API checks client organization matches requested organization
  -> API sends normalized input to OPA
  -> API appends decision log
  -> API returns allow/deny
```

Key files:

- `apps/api/src/routes/v1/policies.ts`
- `apps/api/src/lib/access-clients.ts`
- `apps/api/src/services/policy-service.ts`
- `packages/db/src/repositories/access-control-repository.ts`

### Policy Creation

```text
Admin submits name, resourceType, action, regoSource
  -> Zod validates payload
  -> service confirms owner/admin role
  -> Rego package is extracted
  -> package must start with gatekeeper.policies.
  -> Rego must define allow
  -> access_policies row is created
  -> access_policy_versions row is created as draft
  -> audit event is recorded
```

Key files:

- `apps/api/src/routes/v1/policies.ts`
- `apps/api/src/services/policy-service.ts`
- `apps/api/src/lib/opa-bundle.ts`

### Policy Publish

```text
Admin publishes a version
  -> repository transaction loads policy/version
  -> previous published version becomes archived
  -> selected version becomes published
  -> policy.activeVersionId is updated
  -> API builds latest OPA bundle from all published versions
  -> bundle artifact metadata is stored
  -> audit event is recorded
```

Key files:

- `packages/db/src/repositories/access-control-repository.ts`
- `apps/api/src/services/policy-service.ts`
- `apps/api/src/lib/opa-bundle.ts`

### OPA Bundle Polling

```text
OPA starts with infra/opa/config.yml
  -> OPA polls Gatekeeper service
  -> GET /api/v1/opa/bundles/latest
  -> Authorization: Bearer OPA_BUNDLE_TOKEN
  -> API returns gzip bundle with ETag/checksum
  -> OPA evaluates future decisions using new policies
```

Key files:

- `infra/opa/config.yml`
- `docker-compose.yml`
- `apps/api/src/routes/v1/policies.ts`
- `apps/api/src/lib/opa-bundle.ts`

## Why These Technologies

### Why Hono?

Hono is small, fast, and uses standard `Request`/`Response` primitives. It has
good TypeScript support and fits well for a clean API layer.

### Why Next.js?

The app needs protected pages, auth route handling, and a rich operator console.
Next.js App Router supports server/client composition and same-origin API proxy
routes.

### Why Better Auth?

Better Auth provides users, sessions, organization memberships, roles, and
invitations. That saves effort and lets Gatekeeper focus on authorization
policy.

### Why Drizzle?

Drizzle keeps the schema in TypeScript and gives explicit SQL-shaped queries
without a separate query engine. Repositories stay plain and testable.

### Why OPA/Rego?

Authorization rules can become complex. OPA/Rego lets policies be expressed as
data-driven policy-as-code instead of scattered hardcoded `if` statements.

### Why Turborepo?

The project has multiple apps and shared packages. Turborepo runs tasks through
a dependency graph and caches outputs, while pnpm workspaces enforce package
boundaries.

### Why BullMQ/Redis?

Invitations, webhooks, and other side effects can be retried asynchronously.
BullMQ gives durable queue behavior locally with Redis.

## Interview Questions And Strong Answers

### What problem does Gatekeeper solve?

It centralizes authorization for SaaS systems. Instead of each service
hardcoding permission checks, services ask Gatekeeper for a decision. Policies
are versioned, published to OPA, evaluated consistently, and logged.

### Is this authentication or authorization?

Both exist, but the core project is authorization. Better Auth handles
authentication and organization sessions. Gatekeeper handles authorization
decisions using policies.

### What is OPA?

OPA is the policy engine. It evaluates Rego policies against JSON input and
returns a decision. In this project, the Node API calls OPA over HTTP and OPA
polls the API for updated bundles.

### What is Rego?

Rego is OPA's policy language. In Gatekeeper, a Rego policy defines rules like
`allow if input.subject.role == "admin"`. The policy reads normalized input:
subject, resource, action, and context.

### How do you enforce multi-tenancy?

Every policy, version, client, and decision is scoped through `organizationId`.
User decisions must match the user's active organization. Service-client
decisions must match the client's organization. Policy lookup and management are
filtered by organization.

### What happens when OPA is down?

The decision path fails closed. `evaluateTrustedDecision` catches the OPA error,
logs the failed decision attempt with an evaluation error, records metrics, and
throws `503 SERVICE_UNAVAILABLE`.

### Why are service-client tokens hashed?

Because they are credentials. The plaintext token is shown once, then only a
SHA-256 hash is stored. Later requests hash the presented token and compare by
hash. This limits damage if database rows are exposed.

### What does publishing a policy do?

Publishing changes the active policy version. The previous published version is
archived, the selected version is marked published, `activeVersionId` is
updated, and a new OPA bundle artifact is generated.

### Why have policy versions?

Versions make policy changes auditable and reversible. Admins can create drafts,
publish tested versions, archive old versions automatically, and rollback to a
previous archived version.

### What is the role of `packages/shared`?

It holds shared Zod schemas, DTO types, response envelopes, constants, and the
guided policy builder. The API uses these schemas for validation and the web app
uses them to validate API responses, reducing contract drift.

### What is the role of the web console?

It is an operator UI. Admins can create policies, inspect versions, publish or
rollback versions, run decisions in a lab, and manage service clients.

### How is this tested?

Unit tests cover policy-service behavior, OPA bundle generation, guided Rego
generation, API route behavior, and auth failure cases. Playwright smoke tests
verify the public home page and API docs.

### What would you improve next?

Good answers:

- Add integration tests with real Postgres and OPA containers.
- Add policy simulation before publish.
- Add Rego unit-test execution through OPA.
- Add richer policy review/approval workflow.
- Add rate limiting for service-client decisions.
- Add key rotation for service-client tokens and OPA bundle tokens.

## Code Map For Deep Dives

| Question                                  | Start Here                                                  |
| ----------------------------------------- | ----------------------------------------------------------- |
| How is the API created?                   | `apps/api/src/app.ts`                                       |
| How are v1 routes mounted?                | `apps/api/src/routes/v1/index.ts`                           |
| How are policy routes implemented?        | `apps/api/src/routes/v1/policies.ts`                        |
| How is auth context resolved?             | `apps/api/src/middleware/auth-context.ts`                   |
| How are protected routes enforced by OPA? | `apps/api/src/middleware/policy-enforcement.ts`             |
| Where is business logic for policies?     | `apps/api/src/services/policy-service.ts`                   |
| Where is OPA called?                      | `apps/api/src/lib/opa-client.ts`                            |
| Where are OPA bundles generated?          | `apps/api/src/lib/opa-bundle.ts`                            |
| Where are access-client tokens generated? | `apps/api/src/lib/access-clients.ts`                        |
| Where is Rego generated from UI choices?  | `packages/shared/src/policy-builder.ts`                     |
| Where are policy tables defined?          | `packages/db/src/schema/policies.ts`                        |
| Where are policy DB operations?           | `packages/db/src/repositories/access-control-repository.ts` |
| Where is Better Auth configured?          | `packages/auth/src/server.ts`                               |
| Where are sessions normalized?            | `packages/auth/src/session.ts`                              |
| Where is the access-control UI?           | `apps/web/components/access-control-workspace.tsx`          |
| Where does the web app call the API?      | `apps/web/lib/api-client.ts`                                |
| Where are React Query hooks?              | `apps/web/lib/queries.ts`                                   |
| Where is OPA configured?                  | `infra/opa/config.yml`                                      |
| Where is local infra configured?          | `docker-compose.yml`                                        |

## Key Implementation Details To Memorize

- Root scripts use `turbo run`.
- Node version is `>=22`.
- Package manager is `pnpm@10.17.0`.
- API package is `@acme/api`.
- Web package is `@acme/web`.
- API prefix is `/api/v1`.
- API docs are served at `/api/v1/docs`.
- Metrics are served at `/metrics`.
- OPA bundle endpoint is `/api/v1/opa/bundles/latest`.
- Decision endpoint is `POST /api/v1/decisions`.
- Service client tokens start with `gk_live_`.
- OPA bundle token is `OPA_BUNDLE_TOKEN`.
- OPA container image is configured in `docker-compose.yml`.

## Sample Decision Input

```json
{
  "organizationId": "0faef1a3-1a0f-4cf6-96a0-a9382c006f17",
  "subject": {
    "id": "user_123",
    "role": "admin",
    "email": "admin@example.com",
    "attributes": {
      "department": "security"
    }
  },
  "resource": {
    "type": "gatekeeper.audit_logs",
    "id": "audit_123",
    "ownerId": null,
    "attributes": {
      "sensitivity": "restricted"
    }
  },
  "action": "read",
  "context": {
    "requestId": "request-1",
    "timestamp": "2026-05-03T10:00:00.000Z",
    "ipAddress": "127.0.0.1",
    "userAgent": "orders-api",
    "method": "GET",
    "path": "/api/v1/audit-logs",
    "attributes": {}
  }
}
```

## Rehearsal Prompts

Practice these out loud:

- "Walk me through the request flow for `/api/v1/decisions`."
- "How does OPA receive policies?"
- "What is the difference between a policy and a policy version?"
- "Why did you use Rego instead of hardcoded role checks?"
- "What happens if an admin publishes a bad policy?"
- "How would you prevent one organization from accessing another?"
- "Where are service-client tokens stored?"
- "How would you scale this system?"
- "How would you debug a deny decision?"
- "How would you add approval workflow before publishing policies?"

## Debugging Stories You Can Tell

### Deny Decision Investigation

1. Check the API response reason and decision ID.
2. Look up `access_decision_logs` by decision ID.
3. Inspect subject/resource/action/context input.
4. Check active policy version for that organization/resource/action.
5. Check whether OPA has pulled the latest bundle.
6. Check OPA health at `/health?bundles`.

### OPA Bundle Issue

1. Confirm API is running.
2. Confirm `OPA_BUNDLE_TOKEN` matches in Docker/root env and API env.
3. Check `GET /api/v1/opa/bundles/latest` with the bearer token.
4. Check bundle ETag/checksum.
5. Check OPA container logs.
6. Wait for `OPA_BUNDLE_POLL_SECONDS` or restart OPA locally.

## Short Flashcards

Q: What is the PDP here?
A: OPA.

Q: What is the PEP here?
A: Hono middleware/routes enforcing OPA decisions.

Q: What does Rego evaluate?
A: JSON input with subject, resource, action, context, and organization ID.

Q: What is default deny?
A: Deny unless a policy explicitly allows.

Q: Why store token hashes?
A: To avoid storing plaintext credentials.

Q: Why policy versions?
A: Auditability, rollback, and safe publishing.

Q: What updates OPA?
A: OPA polls the protected bundle endpoint.

Q: Where are contracts shared?
A: `packages/shared`.

Q: Which package owns database access?
A: `packages/db`.

Q: Which package owns auth config?
A: `packages/auth`.

## Final Interview Close

Use this when the interviewer asks for final thoughts:

> The main engineering idea in Gatekeeper is separation of concerns. Better Auth
> proves identity, Gatekeeper models authorization policy, OPA evaluates those
> policies, Postgres records lifecycle and decision history, and the web console
> gives operators a safe way to manage everything. The system is designed to fail
> closed, keep decisions auditable, and avoid scattering permission logic across
> every route and service.
