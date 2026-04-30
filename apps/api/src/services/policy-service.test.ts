import type {
  AccessControlRepository,
  AuditRepository,
  WebhookRepository,
} from "@acme/db";
import type { AccessDecisionInput, AuthRole } from "@acme/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OpaClient } from "../lib/opa-client";
import { PolicyService } from "./policy-service";

vi.mock("@acme/auth", () => ({
  canManageMembers: (role: AuthRole | null | undefined) =>
    role === "owner" || role === "admin",
}));

const authContext = {
  session: {
    id: "session-1",
    userId: "4d94bf8f-b3d9-49d2-a737-932b40db673a",
    expiresAt: new Date("2026-01-10T10:00:00.000Z"),
    createdAt: new Date("2026-01-01T10:00:00.000Z"),
    updatedAt: new Date("2026-01-01T10:00:00.000Z"),
    token: "session-token",
    activeOrganizationId: "0faef1a3-1a0f-4cf6-96a0-a9382c006f17",
  },
  user: {
    id: "4d94bf8f-b3d9-49d2-a737-932b40db673a",
    name: "Ada Lovelace",
    email: "ada@example.com",
    emailVerified: true,
    image: null,
    createdAt: new Date("2026-01-01T10:00:00.000Z"),
    updatedAt: new Date("2026-01-01T10:00:00.000Z"),
  },
  organizationId: "0faef1a3-1a0f-4cf6-96a0-a9382c006f17",
  organization: {
    id: "0faef1a3-1a0f-4cf6-96a0-a9382c006f17",
    name: "Acme Platform",
    slug: "acme-platform",
    logo: null,
    createdAt: new Date("2026-01-01T10:00:00.000Z").toISOString(),
    metadata: {},
  },
  organizations: [],
  role: "owner" as const,
};

const policy = {
  id: "45f96164-1e34-4282-a344-bf75216e010a",
  organizationId: authContext.organizationId,
  name: "Audit readers",
  description: null,
  resourceType: "gatekeeper.audit_logs",
  action: "read",
  activeVersionId: null,
  createdBy: authContext.user.id,
  createdAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
  updatedAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
};

const policyVersion = {
  id: "45f96164-1e34-4282-a344-bf75216e010b",
  policyId: policy.id,
  version: 1,
  status: "draft" as const,
  packageName: "gatekeeper.policies.audit_readers",
  regoSource:
    "package gatekeeper.policies.audit_readers\nimport rego.v1\nallow if true\n",
  tests: [],
  validationError: null,
  publishedAt: null,
  createdBy: authContext.user.id,
  createdAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
  updatedAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
};

const decisionInput: AccessDecisionInput = {
  organizationId: authContext.organizationId,
  subject: {
    id: authContext.user.id,
    role: "owner",
    email: authContext.user.email,
    attributes: {},
  },
  resource: {
    type: "gatekeeper.audit_logs",
    id: authContext.organizationId,
    ownerId: null,
    attributes: {},
  },
  action: "read",
  context: {
    requestId: "request-1",
    timestamp: new Date("2026-01-02T12:00:00.000Z").toISOString(),
    ipAddress: "127.0.0.1",
    userAgent: "vitest",
    method: "POST",
    path: "/api/v1/decisions",
    attributes: {},
  },
};

const createMocks = () => {
  const accessControlRepository: AccessControlRepository = {
    listPolicies: vi.fn(async () => ({ items: [policy] })),
    createPolicy: vi.fn(async () => policy),
    findPolicyDetail: vi.fn(async () => ({
      policy,
      versions: [policyVersion],
    })),
    findPolicyByTarget: vi.fn(async () => ({ policy, version: policyVersion })),
    createPolicyVersion: vi.fn(async (input) => ({
      ...policyVersion,
      packageName: input.packageName,
      regoSource: input.regoSource,
    })),
    publishPolicyVersion: vi.fn(async () => ({
      policy,
      version: {
        ...policyVersion,
        status: "published" as const,
        publishedAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
      },
    })),
    markPolicyVersionFailed: vi.fn(async () => undefined),
    rollbackPolicy: vi.fn(async () => ({
      policy,
      version: {
        ...policyVersion,
        status: "published" as const,
      },
    })),
    listPublishedPolicyVersions: vi.fn(async () => [
      {
        policy,
        version: {
          ...policyVersion,
          status: "published" as const,
        },
      },
    ]),
    createBundleArtifact: vi.fn(async () => ({
      id: "45f96164-1e34-4282-a344-bf75216e010d",
      organizationId: authContext.organizationId,
      bundleVersion: 1,
      checksum: "checksum",
      etag: "sha256-checksum",
      createdAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
    })),
    getLatestBundleArtifact: vi.fn(async () => null),
    listAccessClients: vi.fn(async () => ({ items: [] })),
    createAccessClient: vi.fn(async (input) => ({
      id: "45f96164-1e34-4282-a344-bf75216e010c",
      organizationId: input.organizationId,
      name: input.name,
      tokenPrefix: input.tokenPrefix,
      lastUsedAt: null,
      revokedAt: null,
      createdBy: input.createdBy ?? null,
      createdAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
      updatedAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
    })),
    findAccessClientByTokenHash: vi.fn(async () => null),
    touchAccessClient: vi.fn(async () => undefined),
    revokeAccessClient: vi.fn(async () => true),
    appendDecisionLog: vi.fn(async () => undefined),
  };
  const auditRepository: AuditRepository = {
    appendAuditLog: vi.fn(async () => undefined),
    listOrganizationAuditLogs: vi.fn(async () => ({ items: [] })),
  };
  const webhookRepository: WebhookRepository = {
    listOrganizationWebhookEndpoints: vi.fn(async () => ({ items: [] })),
    createWebhookEndpoint: vi.fn(),
    deleteWebhookEndpoint: vi.fn(),
    createWebhookDeliveriesForEvent: vi.fn(async () => []),
    findWebhookDeliveryById: vi.fn(async () => null),
    markWebhookDeliverySuccess: vi.fn(),
    markWebhookDeliveryFailure: vi.fn(),
  };
  const opaClient: OpaClient = {
    evaluate: vi.fn(async () => ({
      allowed: true,
      reason: "Allowed by OPA",
      policyId: policy.id,
      policyVersionId: policyVersion.id,
      opaDecisionId: "opa-decision-1",
      latencyMs: 2,
    })),
    health: vi.fn(async () => true),
  };
  const service = new PolicyService(
    accessControlRepository,
    auditRepository,
    webhookRepository,
    {
      asyncInviteEmail: false,
      outgoingWebhooks: false,
    },
    opaClient,
  );

  return { accessControlRepository, auditRepository, opaClient, service };
};

describe("PolicyService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates policies and extracts the Rego package for the first version", async () => {
    const { accessControlRepository, auditRepository, service } = createMocks();

    const result = await service.createPolicy(
      authContext,
      {
        name: "Audit readers",
        resourceType: "gatekeeper.audit_logs",
        action: "read",
        regoSource:
          "package gatekeeper.policies.audit_readers\nimport rego.v1\nallow if true\n",
        tests: [],
      },
      {
        requestId: "request-1",
      },
    );

    expect(result.policy.id).toBe(policy.id);
    expect(accessControlRepository.createPolicyVersion).toHaveBeenCalledWith(
      expect.objectContaining({
        packageName: "gatekeeper.policies.audit_readers",
      }),
    );
    expect(auditRepository.appendAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "policy.created",
      }),
    );
  });

  it("rejects Rego that does not expose an allow decision", async () => {
    const { service } = createMocks();

    await expect(
      service.createPolicy(
        authContext,
        {
          name: "Broken policy",
          resourceType: "gatekeeper.audit_logs",
          action: "read",
          regoSource: "package gatekeeper.policies.broken\n",
          tests: [],
        },
        {},
      ),
    ).rejects.toThrow(/allow/);
  });

  it("creates access client tokens with hashed storage values", async () => {
    const { accessControlRepository, service } = createMocks();

    const result = await service.createAccessClient(
      authContext,
      { name: "CI evaluator" },
      {},
    );

    expect(result.token).toMatch(/^gk_live_/);
    expect(accessControlRepository.createAccessClient).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        tokenPrefix: expect.stringMatching(/^gk_live_/),
      }),
    );
  });

  it("evaluates and logs OPA decisions", async () => {
    const { accessControlRepository, service } = createMocks();

    const result = await service.evaluateDecision(decisionInput, {
      kind: "user",
      authContext,
    });

    expect(result.allowed).toBe(true);
    expect(accessControlRepository.appendDecisionLog).toHaveBeenCalledWith(
      expect.objectContaining({
        decision: expect.objectContaining({
          policyId: policy.id,
          policyVersionId: policyVersion.id,
        }),
      }),
    );
  });
});
