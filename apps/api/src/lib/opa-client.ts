import type { ApiEnv } from "@acme/config";
import type { AccessDecisionInput } from "@acme/shared";

export type OpaDecision = {
  allowed: boolean;
  reason: string;
  policyId: string | null;
  policyVersionId: string | null;
  opaDecisionId: string | null;
  latencyMs: number;
};

type OpaDecisionResponse = {
  decision_id?: string;
  result?: {
    allowed?: boolean;
    allow?: boolean;
    reason?: string;
    policy_id?: string | null;
    policy_version_id?: string | null;
    policyId?: string | null;
    policyVersionId?: string | null;
  };
};

export interface OpaClient {
  evaluate(input: AccessDecisionInput): Promise<OpaDecision>;
  health(): Promise<boolean>;
}

export class HttpOpaClient implements OpaClient {
  private readonly baseUrl: string;
  private readonly decisionPath: string;

  constructor(env: Pick<ApiEnv, "OPA_URL" | "OPA_DECISION_PATH">) {
    this.baseUrl = env.OPA_URL.replace(/\/$/, "");
    this.decisionPath = env.OPA_DECISION_PATH.replace(/^\/+/, "");
  }

  async evaluate(input: AccessDecisionInput): Promise<OpaDecision> {
    const startedAt = performance.now();
    const response = await fetch(
      `${this.baseUrl}/v1/data/${this.decisionPath}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ input }),
        signal: AbortSignal.timeout(5_000),
      },
    );
    const latencyMs = Number((performance.now() - startedAt).toFixed(2));

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`OPA decision failed (${response.status}): ${body}`);
    }

    const payload = (await response.json()) as OpaDecisionResponse;
    const result = payload.result;

    if (!result) {
      return {
        allowed: false,
        reason: "OPA did not return a decision result",
        policyId: null,
        policyVersionId: null,
        opaDecisionId: payload.decision_id ?? null,
        latencyMs,
      };
    }

    return {
      allowed: Boolean(result.allowed ?? result.allow),
      reason: result.reason ?? "OPA evaluated the request",
      policyId: result.policy_id ?? result.policyId ?? null,
      policyVersionId:
        result.policy_version_id ?? result.policyVersionId ?? null,
      opaDecisionId: payload.decision_id ?? null,
      latencyMs,
    };
  }

  async health(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/health?bundles`, {
        method: "GET",
        signal: AbortSignal.timeout(2_000),
      });

      return response.ok;
    } catch {
      return false;
    }
  }
}
