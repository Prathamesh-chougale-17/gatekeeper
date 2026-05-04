# Interview Readiness Plan

This plan is for becoming interview-ready on Gatekeeper. The goal is not to
memorize every file. The goal is to explain the project as a production system:
what problem it solves, why the architecture exists, how a request moves through
it, what tradeoffs were made, and how you verified it.

## One-Line Project Description

Gatekeeper is a multi-tenant authorization control plane for SaaS apps.
Organization admins manage Rego policies in the console; the system publishes
those policies to Open Policy Agent (OPA), exposes allow/deny decisions for
users and services, and records audit/decision logs for operational visibility.

## What You Should Be Able To Explain

By the end of this plan, you should be able to answer these without looking at
the code:

- Why this project exists.
- Difference between authentication and authorization.
- Difference between RBAC, ABAC, and policy-based authorization.
- What OPA and Rego do in this project.
- How policies are created, versioned, published, bundled, and evaluated.
- How human users and service clients authenticate.
- How multi-tenancy is enforced with organization IDs.
- Why the repo is split into `apps/*` and `packages/*`.
- What happens when OPA is unavailable.
- What you tested and what you would improve next.

## Recommended Study Order

### Phase 1: Run The Product And Build A Mental Model

Time: 1 day

Do this first because interviews are easier when you can visualize the product.

Commands:

```bash
pnpm install
docker compose up -d postgres redis opa
pnpm db:migrate
pnpm --filter @acme/api dev
pnpm --filter @acme/web dev
```

Open:

- `http://localhost:3000`
- `http://localhost:3000/access-control`
- `http://localhost:3000/api/v1/docs`
- `http://localhost:3001/api/v1/health`

Walk through:

- Sign up or sign in.
- Create/select a workspace.
- Open Access Control.
- Create a policy from the guided builder.
- Publish the policy.
- Run a decision in Decision Lab.
- Create a service client and observe that the plaintext token is shown once.

What to write in your own words:

- What is a workspace/organization?
- What is a policy?
- What is a policy version?
- What does "publish" mean?
- What is the difference between the Access Control console and the decision
  API?

### Phase 2: Understand The Monorepo Shape

Time: half day

Read:

- `README.md`
- `docs/architecture.md`
- `docs/packages.md`
- `package.json`
- `turbo.json`
- `pnpm-workspace.yaml`

What to understand:

- `apps/web` is the Next.js UI and same-origin auth/proxy layer.
- `apps/api` is the Hono HTTP API.
- `packages/shared` contains Zod contracts used by both API and web.
- `packages/auth` owns Better Auth config and session resolution.
- `packages/db` owns Drizzle schemas and repositories.
- `packages/jobs` owns BullMQ queues and domain-event fanout.
- `packages/logger` and `packages/observability` keep logging/tracing out of
  business logic.

Interview answer:

> I used a Turborepo monorepo so the web app, API, shared contracts, auth,
> database repositories, jobs, and observability code could evolve together
> while still having clear package boundaries. The root scripts delegate to
> `turbo run`, so builds and tests can use the dependency graph and caching.

### Phase 3: Authentication, Organizations, And Roles

Time: 1 day

Read:

- `packages/auth/src/server.ts`
- `packages/auth/src/session.ts`
- `packages/auth/src/authorization.ts`
- `apps/api/src/middleware/auth-context.ts`
- `apps/web/app/api/auth/[...all]/route.ts`

What to understand:

- Better Auth manages users, sessions, organizations, members, and invitations.
- The project uses cookie-based user sessions for human users.
- `resolveAuthContext` converts a raw request into the current user,
  organization, and role.
- Roles are `owner`, `admin`, and `member`.
- Owner/admin are privileged for access-control management.

Important distinction:

- Authentication asks: "Who are you?"
- Authorization asks: "Are you allowed to do this action on this resource?"

Interview answer:

> Authentication is handled by Better Auth. Authorization is handled by
> Gatekeeper policies. I keep them separate because login/session management is
> not the same as evaluating business-specific access rules. The API first
> resolves the user's organization context and role, then protected routes can
> ask the policy engine for an allow/deny decision.

### Phase 4: OPA, Rego, And Policy Evaluation

Time: 2 days

Read:

- `packages/shared/src/policy-builder.ts`
- `apps/api/src/lib/opa-bundle.ts`
- `apps/api/src/lib/opa-client.ts`
- `apps/api/src/services/policy-service.ts`
- `apps/api/src/middleware/policy-enforcement.ts`
- `infra/opa/config.yml`

Concepts to learn:

- OPA means Open Policy Agent. You wrote "OPC"; in this project the concept is
  OPA.
- Rego is the policy language OPA evaluates.
- A policy decides whether an input should be allowed or denied.
- OPA receives JSON input and returns a JSON result.
- A bundle is a packaged set of Rego/data files that OPA downloads and evaluates.
- This project uses default-deny behavior: if no policy allows a request, the
  request is denied.

Flow to memorize:

```text
Admin writes policy
  -> API validates Rego package and allow rule
  -> policy version stored as draft
  -> admin publishes version
  -> previous published version archived
  -> bundle artifact recorded
  -> OPA polls /api/v1/opa/bundles/latest
  -> service/user calls /api/v1/decisions
  -> API calls OPA /v1/data/gatekeeper/authz/decision
  -> decision is logged and returned
```

Important code facts:

- Policy packages must start with `gatekeeper.policies.`.
- Rego source must define an `allow` decision.
- The route layer validates API payloads with Zod.
- `PolicyService.evaluateTrustedDecision` logs every evaluated decision.
- If OPA is unavailable, the service logs the failed attempt and returns a
  `503 SERVICE_UNAVAILABLE`.

### Phase 5: Database And Persistence

Time: 1 day

Read:

- `packages/db/src/schema/auth.ts`
- `packages/db/src/schema/policies.ts`
- `packages/db/src/schema/audit.ts`
- `packages/db/src/schema/webhooks.ts`
- `packages/db/src/repositories/access-control-repository.ts`
- `packages/db/src/repositories/audit-repository.ts`
- `packages/db/src/repositories/users-repository.ts`

Main tables to know:

- `access_policies`: one policy per organization/resource/action.
- `access_policy_versions`: draft/published/archived/failed Rego versions.
- `access_policy_bundles`: metadata for generated OPA bundles.
- `access_clients`: machine-to-machine tokens, stored as hashes.
- `access_decision_logs`: every allow/deny decision and OPA metadata.
- Auth tables from Better Auth: users, sessions, organizations, members,
  invitations.

Interview answer:

> I kept persistence behind repository functions. The app and service layers do
> not write Drizzle queries directly. This keeps database access testable and
> makes the policy lifecycle easier to reason about, especially around publish
> and rollback transactions.

### Phase 6: API Surface And Service Layer

Time: 1 day

Read:

- `apps/api/src/app.ts`
- `apps/api/src/routes/v1/index.ts`
- `apps/api/src/routes/v1/policies.ts`
- `apps/api/src/routes/v1/users.ts`
- `apps/api/src/routes/v1/webhooks.ts`
- `apps/api/src/lib/http.ts`

What to understand:

- Hono creates the HTTP app.
- CORS, request context, auth hydration, metrics, routes, and error handling are
  wired in `createApp`.
- Routes validate input and call service methods.
- Services own business rules.
- Repositories own persistence.

Interview answer:

> I separated route handlers from service logic. Route handlers are thin:
> validate input, resolve auth, call a service, and return a typed response.
> The service layer handles permission checks, policy lifecycle, OPA calls, audit
> events, and error decisions.

### Phase 7: Frontend Console

Time: 1 day

Read:

- `apps/web/app/page.tsx`
- `apps/web/app/access-control/page.tsx`
- `apps/web/components/access-control-workspace.tsx`
- `apps/web/lib/api-client.ts`
- `apps/web/lib/queries.ts`
- `apps/web/app/api/v1/[...path]/route.ts`

What to understand:

- The web app uses Next.js App Router.
- TanStack Query manages server state.
- `api-client.ts` validates responses using shared Zod contracts.
- The console has four important areas: policy registry, versions, decision lab,
  and service clients.
- Guided policy authoring uses `buildGuidedPolicyRego` from `packages/shared`.

Interview answer:

> The frontend is not just a CRUD wrapper. It is an operator console. It lets
> admins compose policies, inspect versions, publish/rollback, run test
> decisions, and manage service clients. It reuses the same shared contracts as
> the API, so the UI and backend agree on payload shapes.

### Phase 8: Jobs, Audit Logs, Webhooks, And Observability

Time: 1 day

Read:

- `packages/jobs/src/domain-events.ts`
- `packages/jobs/src/queues.ts`
- `apps/api/src/lib/metrics.ts`
- `apps/api/src/services/health-service.ts`
- `docs/observability.md`
- `infra/observability/*`
- `docker-compose.yml`

What to understand:

- Audit logs record important organization events.
- Domain events can fan out to outgoing webhooks.
- BullMQ/Redis handles async jobs.
- Prometheus scrapes metrics.
- Grafana visualizes metrics/logs/traces.
- Loki stores logs.
- Tempo stores traces.
- OpenTelemetry instruments request-level traces.

Interview answer:

> Authorization systems need auditability. I added decision logs and lifecycle
> audit events so operators can answer who changed a policy, which version was
> active, what decision was returned, and whether OPA was healthy.

### Phase 9: Tests And Verification

Time: half day

Read:

- `apps/api/src/tests/app.test.ts`
- `apps/api/src/services/policy-service.test.ts`
- `apps/api/src/lib/opa-bundle.test.ts`
- `packages/shared/src/policy-builder.test.ts`
- `apps/web-e2e/tests/smoke.spec.ts`

Run:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
```

What tests cover:

- API route behavior.
- Auth/role failures.
- Policy creation and Rego validation.
- Access client token creation.
- OPA bundle generation.
- Decision evaluation logging.
- Guided policy builder output.
- Public web and API docs smoke tests.

Interview answer:

> I tested the highest-risk seams: policy lifecycle, bundle generation,
> authorization failures, service-client decisions, and shared policy generation.
> For a next step, I would add integration tests with a real OPA container and
> database-backed publish/evaluate flows.

## Seven-Minute Demo Script

Use this in mock interviews.

1. Start with the problem:
   "In SaaS apps, permission checks often become scattered across services. This
   project centralizes authorization using policies."

2. Show the architecture:
   "The web app is Next.js, the API is Hono, shared contracts live in
   `packages/shared`, persistence is Drizzle/Postgres, and OPA evaluates Rego."

3. Show the console:
   "Admins can create policies, manage versions, publish active policies, and
   test decisions."

4. Create or open a policy:
   "A policy targets a resource type and action, such as
   `gatekeeper.audit_logs` + `read`."

5. Explain Rego:
   "Rego rules inspect normalized input: subject, resource, action, and context.
   The key result is `allow`."

6. Publish:
   "Publishing archives the previous active version and creates an updated OPA
   bundle."

7. Run a decision:
   "A service calls `/api/v1/decisions` with a bearer token. The API validates
   the token hash, calls OPA, logs the decision, and returns allow/deny."

8. Close with reliability:
   "The system records decision logs, exposes health/metrics, and fails closed
   when OPA is unavailable."

## What To Say When Asked "Why Did You Build This?"

Strong answer:

> I built Gatekeeper because authorization becomes painful when rules are
> duplicated across routes and services. I wanted a system where product teams
> can manage access policies centrally, services can ask a single decision API
> for allow/deny answers, and operators can audit policy changes and decisions.
> I chose OPA/Rego because it is built for policy-as-code and can evaluate
> structured JSON input consistently across services.

Avoid saying only:

> I built an auth project.

Better:

> It is not only authentication. It is an authorization control plane. Better
> Auth handles identity and organization sessions. Gatekeeper handles policy
> decisions.

## What To Say When Asked "How Did You Build This?"

Strong answer:

> I started with a TypeScript monorepo so the API, web app, shared DTOs,
> database repositories, and auth helpers could share types safely. Then I added
> Better Auth for users, sessions, organizations, and roles. I modeled policies
> and versions in Postgres using Drizzle. The Hono API exposes policy
> management, service clients, decision evaluation, and an OPA bundle endpoint.
> Policies are written in Rego, packaged into an OPA bundle, and evaluated by an
> OPA sidecar. The web console lets admins create, publish, rollback, and test
> policies. Finally, I added audit logs, metrics, health checks, and tests around
> policy lifecycle and decision evaluation.

## Personal Revision Checklist

Before an interview, make sure you can do these from memory:

- Draw the architecture in 60 seconds.
- Explain one human-user request flow.
- Explain one service-client decision flow.
- Explain one policy publish flow.
- Explain one Rego rule.
- Explain why default deny matters.
- Explain how multi-tenancy is enforced.
- Explain where tokens are stored and why they are hashed.
- Explain what happens when OPA is down.
- Explain what you would improve with more time.

## Common Weak Spots To Fix

- Confusing authentication with authorization.
- Saying "JWT/OAuth" generically when this project mainly uses Better Auth
  cookie sessions plus service-client bearer tokens.
- Saying Rego "runs in Node." Rego is evaluated by OPA; Node calls OPA over HTTP.
- Forgetting that policy versions can be draft, published, archived, or failed.
- Forgetting that OPA pulls bundles from the API using `OPA_BUNDLE_TOKEN`.
- Forgetting that access client plaintext tokens are shown once and only hashes
  are stored.
- Forgetting to mention auditability and decision logs.

## Final Two-Day Revision Loop

Day 1:

- Read `docs/interview-revision-notes.md`.
- Trace `/api/v1/decisions` end to end.
- Trace policy publish end to end.
- Run unit tests.
- Practice the 60-second and 3-minute project pitch.

Day 2:

- Run the app locally.
- Perform the demo script.
- Write one Rego rule manually.
- Practice the question bank from the revision notes.
- Prepare two improvement ideas and two tradeoff answers.
