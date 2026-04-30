import {
  Counter,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from "prom-client";

const register = new Registry();

collectDefaultMetrics({
  register,
  prefix: "acme_api_",
});

const requestCounter = new Counter({
  name: "acme_api_http_requests_total",
  help: "Total number of HTTP requests handled by the API",
  labelNames: ["route", "method", "status_code"] as const,
  registers: [register],
});

const requestDuration = new Histogram({
  name: "acme_api_http_request_duration_ms",
  help: "Latency of API requests in milliseconds",
  labelNames: ["route", "method", "status_code"] as const,
  buckets: [5, 10, 25, 50, 100, 250, 500, 1000, 2000],
  registers: [register],
});

const accessDecisionCounter = new Counter({
  name: "acme_api_access_decisions_total",
  help: "Total number of Gatekeeper policy decisions",
  labelNames: ["outcome", "source"] as const,
  registers: [register],
});

const opaDecisionDuration = new Histogram({
  name: "acme_api_opa_decision_duration_ms",
  help: "Latency of OPA decision requests in milliseconds",
  labelNames: ["outcome"] as const,
  buckets: [1, 5, 10, 25, 50, 100, 250, 500, 1000],
  registers: [register],
});

const bundlePublishCounter = new Counter({
  name: "acme_api_policy_bundle_publish_total",
  help: "Total number of policy bundle publish attempts",
  labelNames: ["outcome"] as const,
  registers: [register],
});

const opaHealthCounter = new Counter({
  name: "acme_api_opa_health_checks_total",
  help: "Total number of OPA health checks",
  labelNames: ["outcome"] as const,
  registers: [register],
});

export const metricsContentType = register.contentType;

export const observeRequest = (input: {
  route: string;
  method: string;
  statusCode: number;
  latency: number;
}) => {
  const labels = {
    route: input.route,
    method: input.method,
    status_code: String(input.statusCode),
  } as const;

  requestCounter.inc(labels);
  requestDuration.observe(labels, input.latency);
};

export const observeAccessDecision = (input: {
  allowed: boolean;
  source: "opa" | "baseline" | "none" | "error";
  latency: number;
}) => {
  accessDecisionCounter.inc({
    outcome: input.allowed ? "allow" : "deny",
    source: input.source,
  });
  opaDecisionDuration.observe(
    { outcome: input.allowed ? "allow" : "deny" },
    input.latency,
  );
};

export const observePolicyBundlePublish = (outcome: "success" | "failure") => {
  bundlePublishCounter.inc({ outcome });
};

export const observeOpaHealth = (outcome: "healthy" | "unhealthy") => {
  opaHealthCounter.inc({ outcome });
};

export const renderMetrics = async () => register.metrics();
