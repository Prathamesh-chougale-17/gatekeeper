import { timingSafeEqual } from "node:crypto";

import type { ApiEnv } from "@acme/config";
import {
  AccessClientListDtoSchema,
  AccessDecisionInputSchema,
  AccessDecisionResultDtoSchema,
  CreateAccessClientInputSchema,
  CreateAccessClientResultDtoSchema,
  CreatePolicyInputSchema,
  CreatePolicyVersionInputSchema,
  DeleteAccessClientResultDtoSchema,
  PolicyDetailDtoSchema,
  PolicyListDtoSchema,
  PolicyVersionDtoSchema,
  PublishPolicyVersionResultDtoSchema,
  RollbackPolicyResultDtoSchema,
} from "@acme/shared";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";

import { parseBearerToken } from "../../lib/access-clients";
import { AppError, jsonSuccess } from "../../lib/http";
import { requireAuthenticatedUser } from "../../middleware/auth-context";
import type { AppContext } from "../../middleware/request-context";
import type { PolicyService } from "../../services/policy-service";

const PolicyParamsSchema = z.object({
  policyId: z.uuid(),
});

const PolicyVersionParamsSchema = z.object({
  policyId: z.uuid(),
  versionId: z.uuid(),
});

const AccessClientParamsSchema = z.object({
  clientId: z.uuid(),
});

const safeTokenEquals = (
  received: string | null,
  expected: string,
): boolean => {
  if (!received) {
    return false;
  }

  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);

  if (receivedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(receivedBuffer, expectedBuffer);
};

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

const getAuditRequestMetadata = (c: Parameters<typeof jsonSuccess>[0]) => {
  const requestHeaders = new Headers(c.req.raw.headers);

  return {
    requestId: c.get("requestId"),
    ipAddress: getClientIpAddress(requestHeaders),
    userAgent: requestHeaders.get("user-agent"),
  };
};

export const createPolicyRoutes = ({
  env,
  policyService,
}: {
  env: ApiEnv;
  policyService: PolicyService;
}) => {
  const router = new Hono<AppContext>();

  router.use("/policies", requireAuthenticatedUser());
  router.use("/policies/:policyId", requireAuthenticatedUser());
  router.use("/policies/:policyId/versions", requireAuthenticatedUser());
  router.use(
    "/policies/:policyId/versions/:versionId/publish",
    requireAuthenticatedUser(),
  );
  router.use("/policies/:policyId/rollback", requireAuthenticatedUser());
  router.use("/access-clients", requireAuthenticatedUser());
  router.use("/access-clients/:clientId", requireAuthenticatedUser());

  router.get("/policies", async (c) => {
    const authContext = c.get("auth");

    if (!authContext) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const policies = await policyService.listPolicies(authContext);
    return jsonSuccess(c, 200, PolicyListDtoSchema.parse(policies));
  });

  router.post(
    "/policies",
    zValidator("json", CreatePolicyInputSchema, (result) => {
      if (!result.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Policy payload is invalid",
          {
            issues: result.error.issues,
          },
        );
      }
    }),
    async (c) => {
      const authContext = c.get("auth");

      if (!authContext) {
        throw new AppError(401, "UNAUTHORIZED", "Authentication required");
      }

      const policy = await policyService.createPolicy(
        authContext,
        c.req.valid("json"),
        getAuditRequestMetadata(c),
      );

      return jsonSuccess(c, 201, PolicyDetailDtoSchema.parse(policy));
    },
  );

  router.get(
    "/policies/:policyId",
    zValidator("param", PolicyParamsSchema, (result) => {
      if (!result.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Policy id is invalid", {
          issues: result.error.issues,
        });
      }
    }),
    async (c) => {
      const authContext = c.get("auth");

      if (!authContext) {
        throw new AppError(401, "UNAUTHORIZED", "Authentication required");
      }

      const policy = await policyService.getPolicy(
        authContext,
        c.req.valid("param").policyId,
      );
      return jsonSuccess(c, 200, PolicyDetailDtoSchema.parse(policy));
    },
  );

  router.post(
    "/policies/:policyId/versions",
    zValidator("param", PolicyParamsSchema, (result) => {
      if (!result.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Policy id is invalid", {
          issues: result.error.issues,
        });
      }
    }),
    zValidator("json", CreatePolicyVersionInputSchema, (result) => {
      if (!result.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Policy version payload is invalid",
          {
            issues: result.error.issues,
          },
        );
      }
    }),
    async (c) => {
      const authContext = c.get("auth");

      if (!authContext) {
        throw new AppError(401, "UNAUTHORIZED", "Authentication required");
      }

      const version = await policyService.createPolicyVersion(
        authContext,
        c.req.valid("param").policyId,
        c.req.valid("json"),
        getAuditRequestMetadata(c),
      );

      return jsonSuccess(c, 201, PolicyVersionDtoSchema.parse(version));
    },
  );

  router.post(
    "/policies/:policyId/versions/:versionId/publish",
    zValidator("param", PolicyVersionParamsSchema, (result) => {
      if (!result.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Policy version id is invalid",
          {
            issues: result.error.issues,
          },
        );
      }
    }),
    async (c) => {
      const authContext = c.get("auth");

      if (!authContext) {
        throw new AppError(401, "UNAUTHORIZED", "Authentication required");
      }

      const { policyId, versionId } = c.req.valid("param");
      const result = await policyService.publishPolicyVersion(
        authContext,
        policyId,
        versionId,
        getAuditRequestMetadata(c),
      );

      return jsonSuccess(
        c,
        200,
        PublishPolicyVersionResultDtoSchema.parse(result),
      );
    },
  );

  router.post(
    "/policies/:policyId/rollback",
    zValidator("param", PolicyParamsSchema, (result) => {
      if (!result.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Policy id is invalid", {
          issues: result.error.issues,
        });
      }
    }),
    async (c) => {
      const authContext = c.get("auth");

      if (!authContext) {
        throw new AppError(401, "UNAUTHORIZED", "Authentication required");
      }

      const result = await policyService.rollbackPolicy(
        authContext,
        c.req.valid("param").policyId,
        getAuditRequestMetadata(c),
      );

      return jsonSuccess(c, 200, RollbackPolicyResultDtoSchema.parse(result));
    },
  );

  router.get("/access-clients", async (c) => {
    const authContext = c.get("auth");

    if (!authContext) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const clients = await policyService.listAccessClients(authContext);
    return jsonSuccess(c, 200, AccessClientListDtoSchema.parse(clients));
  });

  router.post(
    "/access-clients",
    zValidator("json", CreateAccessClientInputSchema, (result) => {
      if (!result.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Access client payload is invalid",
          {
            issues: result.error.issues,
          },
        );
      }
    }),
    async (c) => {
      const authContext = c.get("auth");

      if (!authContext) {
        throw new AppError(401, "UNAUTHORIZED", "Authentication required");
      }

      const client = await policyService.createAccessClient(
        authContext,
        c.req.valid("json"),
        getAuditRequestMetadata(c),
      );

      return jsonSuccess(
        c,
        201,
        CreateAccessClientResultDtoSchema.parse(client),
      );
    },
  );

  router.delete(
    "/access-clients/:clientId",
    zValidator("param", AccessClientParamsSchema, (result) => {
      if (!result.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Access client id is invalid",
          {
            issues: result.error.issues,
          },
        );
      }
    }),
    async (c) => {
      const authContext = c.get("auth");

      if (!authContext) {
        throw new AppError(401, "UNAUTHORIZED", "Authentication required");
      }

      const result = await policyService.revokeAccessClient(
        authContext,
        c.req.valid("param").clientId,
        getAuditRequestMetadata(c),
      );

      return jsonSuccess(
        c,
        200,
        DeleteAccessClientResultDtoSchema.parse(result),
      );
    },
  );

  router.post(
    "/decisions",
    zValidator("json", AccessDecisionInputSchema, (result) => {
      if (!result.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Decision payload is invalid",
          {
            issues: result.error.issues,
          },
        );
      }
    }),
    async (c) => {
      const token = parseBearerToken(c.req.header("authorization"));
      const client = token
        ? await policyService.resolveAccessClient(token)
        : null;
      const authContext = c.get("auth");

      if (!client && !authContext) {
        throw new AppError(
          401,
          "UNAUTHORIZED",
          "Authentication or access client token required",
        );
      }

      const decision = await policyService.evaluateDecision(
        c.req.valid("json"),
        client
          ? { kind: "client", client }
          : { kind: "user", authContext: authContext! },
      );

      return jsonSuccess(c, 200, AccessDecisionResultDtoSchema.parse(decision));
    },
  );

  router.get("/opa/bundles/latest", async (c) => {
    const token = parseBearerToken(c.req.header("authorization"));

    if (!safeTokenEquals(token, env.OPA_BUNDLE_TOKEN)) {
      throw new AppError(401, "UNAUTHORIZED", "Bundle token is required");
    }

    const bundle = await policyService.getLatestBundle();

    if (c.req.header("if-none-match") === bundle.etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: bundle.etag,
        },
      });
    }

    return new Response(bundle.content, {
      status: 200,
      headers: {
        "Content-Type": "application/gzip",
        "Cache-Control": "no-store",
        ETag: bundle.etag,
        "X-Policy-Bundle-Checksum": bundle.checksum,
      },
    });
  });

  return router;
};
