import type { MiddlewareHandler } from "hono";

import { AppError } from "../lib/http";
import type { AppContext } from "./request-context";
import {
  toDecisionInputForAuthContext,
  type PolicyService,
} from "../services/policy-service";

const getClientIpAddress = (headers: Headers): string | null => {
  const forwardedFor = headers.get("x-forwarded-for");

  if (forwardedFor) {
    const [firstAddress] = forwardedFor
      .split(",")
      .map((candidate) => candidate.trim())
      .filter(Boolean);

    if (firstAddress) {
      return firstAddress;
    }
  }

  return headers.get("cf-connecting-ip") ?? headers.get("x-real-ip") ?? null;
};

export const enforcePolicy = ({
  policyService,
  resourceType,
  action,
  getResourceId,
}: {
  policyService: PolicyService;
  resourceType: string;
  action: string;
  getResourceId?: (
    c: Parameters<MiddlewareHandler<AppContext>>[0],
  ) => string | null | undefined;
}): MiddlewareHandler<AppContext> => {
  return async (c, next) => {
    const authContext = c.get("auth");

    if (!authContext) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const requestHeaders = new Headers(c.req.raw.headers);
    const decision = await policyService.evaluateTrustedDecision(
      toDecisionInputForAuthContext({
        authContext,
        requestId: c.get("requestId"),
        ipAddress: getClientIpAddress(requestHeaders),
        userAgent: requestHeaders.get("user-agent"),
        method: c.req.method,
        path: c.req.path,
        resourceType,
        resourceId: getResourceId?.(c) ?? authContext.organizationId,
        action,
      }),
    );

    if (!decision.allowed) {
      throw new AppError(403, "FORBIDDEN", decision.reason, {
        decisionId: decision.decisionId,
      });
    }

    await next();
  };
};
