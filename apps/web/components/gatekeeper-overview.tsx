"use client";

import Link from "next/link";

import {
  ActivityIcon,
  ArrowRightIcon,
  Badge,
  BracesIcon,
  Button,
  CheckCircle2Icon,
  KeyRoundIcon,
  RadioTowerIcon,
  ShieldCheckIcon,
  Skeleton,
  cn,
} from "@acme/ui";

import { useHealthQuery } from "@/lib/queries";

const signalClassName =
  "rounded-xl border border-border bg-card/85 p-4 transition-colors hover:bg-muted/35";
const labelClassName =
  "text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground";

const statusLabel = {
  up: "Operational",
  degraded: "Degraded",
  down: "Down",
} as const;

function StatusDot({ status }: { status: "up" | "degraded" | "down" }) {
  return (
    <span
      className={cn(
        "size-2 rounded-full",
        status === "up" && "bg-teal-500",
        status === "degraded" && "bg-amber-500",
        status === "down" && "bg-destructive",
      )}
    />
  );
}

export function GatekeeperOverview({ environment }: { environment: string }) {
  const healthQuery = useHealthQuery();
  const health = healthQuery.data;
  const opaStatus = health?.checks.opa.status ?? "degraded";

  return (
    <div className="flex flex-col gap-8">
      <section className="relative overflow-hidden rounded-xl border border-border bg-card px-5 py-8 shadow-sm shadow-foreground/5 sm:px-8 lg:px-10 lg:py-12">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_18%,rgba(20,184,166,0.16),transparent_32rem),linear-gradient(135deg,rgba(245,158,11,0.08),transparent_22rem)]" />
        <div className="relative grid gap-8 lg:grid-cols-[minmax(0,0.92fr)_minmax(28rem,0.62fr)] lg:items-center">
          <div className="max-w-4xl">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">Production ABAC</Badge>
              <Badge variant="secondary">OPA sidecar</Badge>
              <Badge variant="outline">Bundle distribution</Badge>
            </div>
            <h1 className="mt-5 max-w-4xl text-5xl font-semibold leading-none tracking-tight text-foreground md:text-7xl">
              Gatekeeper
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-muted-foreground">
              API-first authorization for teams that need policy lifecycle,
              service-client access, decision logs, and OPA-backed enforcement
              in one calm control plane.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href="/access-control">
                <Button size="lg">
                  Open console
                  <ArrowRightIcon data-icon="inline-end" />
                </Button>
              </Link>
              <Link href="/api/v1/docs" prefetch={false}>
                <Button size="lg" variant="secondary">
                  API docs
                </Button>
              </Link>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background/80 p-4 shadow-sm backdrop-blur">
            <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
              <div>
                <p className={labelClassName}>Decision pipeline</p>
                <p className="mt-1 text-lg font-semibold text-foreground">
                  Request to verdict
                </p>
              </div>
              {healthQuery.isPending ? (
                <Skeleton className="h-7 w-28" />
              ) : (
                <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold">
                  <StatusDot status={opaStatus} />
                  OPA {statusLabel[opaStatus]}
                </span>
              )}
            </div>
            <div className="grid gap-3 pt-4">
              {[
                {
                  icon: ShieldCheckIcon,
                  title: "Normalize request",
                  copy: "Subject, resource, action, and request context.",
                },
                {
                  icon: BracesIcon,
                  title: "Evaluate Rego",
                  copy: "Published policy modules route through one stable entrypoint.",
                },
                {
                  icon: CheckCircle2Icon,
                  title: "Return decision",
                  copy: "Allow or deny with reason, policy version, and OPA latency.",
                },
              ].map((item, index) => {
                const Icon = item.icon;

                return (
                  <div
                    key={item.title}
                    className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-3 rounded-lg border border-border bg-card/80 p-3"
                  >
                    <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
                      <Icon />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-muted-foreground">
                          0{index + 1}
                        </span>
                        <p className="font-medium text-foreground">
                          {item.title}
                        </p>
                      </div>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        {item.copy}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))]">
        <div className={signalClassName}>
          <ActivityIcon className="text-primary" />
          <p className={`${labelClassName} mt-4`}>Environment</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
            {environment}
          </p>
        </div>
        <div className={signalClassName}>
          <RadioTowerIcon className="text-primary" />
          <p className={`${labelClassName} mt-4`}>OPA status</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
            {healthQuery.isPending ? "Checking" : statusLabel[opaStatus]}
          </p>
        </div>
        <div className={signalClassName}>
          <KeyRoundIcon className="text-primary" />
          <p className={`${labelClassName} mt-4`}>Access clients</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
            Hashed
          </p>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)]">
        <div className="rounded-xl border border-border bg-card/85 p-5">
          <p className={labelClassName}>Demo path</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
            Show the production surface first
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            The console is live API first, but fills empty local databases with
            labeled demo data so a presentation always has policies, clients,
            OPA status, and a decision result to inspect.
          </p>
        </div>
        <div className="grid gap-0 overflow-hidden rounded-xl border border-border bg-card/85">
          {[
            "Create a raw Rego policy for a sensitive action.",
            "Publish a version and produce a bundle for OPA polling.",
            "Run the decision lab and inspect allow, reason, id, and latency.",
            "Issue a service-client token and show the one-time reveal flow.",
          ].map((step, index) => (
            <div
              key={step}
              className="flex items-center gap-4 border-b border-border px-5 py-4 last:border-b-0"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-sm font-semibold text-foreground">
                {index + 1}
              </span>
              <p className="text-sm font-medium text-foreground">{step}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
