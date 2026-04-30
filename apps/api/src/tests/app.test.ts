import { loadApiEnv } from "@acme/config";
import type {
  AccessControlRepository,
  AuditRepository,
  UsersRepository,
  WebhookRepository,
} from "@acme/db";
import type {
  CreateWebhookEndpointResultDto,
  DeleteWebhookEndpointResultDto,
  ApiResponse,
  AuditLogListDto,
  AuthRole,
  CreateInvitationResultDto,
  CreateWorkspaceResultDto,
  CurrentUserDto,
  HealthDto,
  InvitationPreviewDto,
  OnboardingStateDto,
  WebhookEndpointListDto,
  UsersWorkspaceDto,
  AcceptInvitationResultDto,
  PolicyListDto,
  PolicyDetailDto,
  CreateAccessClientResultDto,
  AccessDecisionResultDto,
} from "@acme/shared";
import { APP_VERSION } from "@acme/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OpaClient } from "../lib/opa-client";

const authUser = {
  id: "4d94bf8f-b3d9-49d2-a737-932b40db673a",
  name: "Ada Lovelace",
  email: "ada@example.com",
  emailVerified: true,
  image: null,
  createdAt: new Date("2026-01-01T10:00:00.000Z"),
  updatedAt: new Date("2026-01-01T10:00:00.000Z"),
};

const baseOrganization = {
  id: "0faef1a3-1a0f-4cf6-96a0-a9382c006f17",
  name: "Acme Platform",
  slug: "acme-platform",
  logo: null,
  createdAt: new Date("2026-01-01T10:00:00.000Z").toISOString(),
  metadata: {},
};

type MockAuthContext = {
  session: {
    id: string;
    userId: string;
    expiresAt: Date;
    createdAt: Date;
    updatedAt: Date;
    token: string;
    activeOrganizationId: string | null;
  };
  user: typeof authUser;
  organizationId: string | null;
  organization: typeof baseOrganization | null;
  organizations: (typeof baseOrganization)[];
  role: AuthRole | null;
};

const authContext: MockAuthContext = {
  session: {
    id: "session-1",
    userId: authUser.id,
    expiresAt: new Date("2026-01-10T10:00:00.000Z"),
    createdAt: new Date("2026-01-01T10:00:00.000Z"),
    updatedAt: new Date("2026-01-01T10:00:00.000Z"),
    token: "session-token",
    activeOrganizationId: baseOrganization.id,
  },
  user: authUser,
  organizationId: baseOrganization.id,
  organization: baseOrganization,
  organizations: [baseOrganization],
  role: "owner",
};

let currentAuthContext = authContext;
const {
  createInvitationMock,
  createOrganizationMock,
  acceptInvitationMock,
  setActiveOrganizationMock,
} = vi.hoisted(() => ({
  createInvitationMock: vi.fn(async () => ({
    id: "a079fe59-bcec-4ceb-a07b-dc0a439e0d76",
  })),
  createOrganizationMock: vi.fn(async () => ({
    id: "58e7783f-8921-4dd3-81ed-cb82f37c1cd2",
  })),
  acceptInvitationMock: vi.fn(async () => ({
    id: "6a9d0f58-286f-4f69-9dd1-a8f44f1546f0",
  })),
  setActiveOrganizationMock: vi.fn(async () => undefined),
}));

vi.mock("@acme/auth", () => ({
  canManageMembers: (role: string | null | undefined) =>
    role === "owner" || role === "admin",
  auth: {
    api: {
      acceptInvitation: acceptInvitationMock,
      createInvitation: createInvitationMock,
      createOrganization: createOrganizationMock,
      setActiveOrganization: setActiveOrganizationMock,
    },
  },
  resolveAuthContext: vi.fn(async (headers: Headers) =>
    headers.get("cookie")?.includes("session=valid")
      ? currentAuthContext
      : null,
  ),
  requireSession: vi.fn(async (headers: Headers) => {
    if (!headers.get("cookie")?.includes("session=valid")) {
      const error = new Error("Authentication required");
      error.name = "UnauthorizedAuthError";
      throw error;
    }

    return currentAuthContext;
  }),
  requireRole: vi.fn(async (headers: Headers, roles?: readonly string[]) => {
    if (!headers.get("cookie")?.includes("session=valid")) {
      const error = new Error("Authentication required");
      error.name = "UnauthorizedAuthError";
      throw error;
    }

    if (
      roles &&
      (!currentAuthContext.role || !roles.includes(currentAuthContext.role))
    ) {
      const error = new Error("Forbidden");
      error.name = "ForbiddenAuthError";
      throw error;
    }

    return currentAuthContext;
  }),
}));

import { createApp } from "../app";

const createRepositories = (): {
  accessControlRepository: AccessControlRepository;
  auditRepository: AuditRepository;
  usersRepository: UsersRepository;
  webhookRepository: WebhookRepository;
} => {
  const members = [
    {
      id: "4d94bf8f-b3d9-49d2-a737-932b40db673a",
      organizationId: baseOrganization.id,
      role: "owner" as const,
      createdAt: new Date("2026-01-01T10:00:00.000Z").toISOString(),
      user: {
        id: authUser.id,
        name: authUser.name,
        email: authUser.email,
        emailVerified: authUser.emailVerified,
        image: authUser.image,
        createdAt: authUser.createdAt.toISOString(),
        updatedAt: authUser.updatedAt.toISOString(),
      },
    },
  ];
  const invitations = [
    {
      id: "6a9d0f58-286f-4f69-9dd1-a8f44f1546f0",
      email: authUser.email,
      role: "member" as const,
      status: "pending",
      expiresAt: new Date("2026-01-03T10:00:00.000Z").toISOString(),
      organizationId: baseOrganization.id,
      inviterId: authUser.id,
      createdAt: new Date("2026-01-02T10:00:00.000Z").toISOString(),
    },
  ];
  const auditLogs: AuditLogListDto = {
    items: [
      {
        id: "1e32e508-867e-48ca-94a4-2a3b304913a3",
        organizationId: baseOrganization.id,
        eventType: "invitation.created",
        actor: {
          userId: authUser.id,
          name: authUser.name,
          email: authUser.email,
          role: "owner",
        },
        targetUserId: null,
        targetEmail: authUser.email,
        targetInvitationId: invitations[0]!.id,
        requestId: "request-1",
        ipAddress: "127.0.0.1",
        userAgent: "vitest",
        metadata: {
          invitedRole: "member",
        },
        createdAt: new Date("2026-01-02T10:00:00.000Z").toISOString(),
      },
    ],
  };
  const webhookEndpoints: WebhookEndpointListDto = {
    items: [
      {
        id: "2d2dbf71-83df-4a9c-9f4e-b525857a7e60",
        organizationId: baseOrganization.id,
        url: "https://example.com/webhooks/acme",
        eventTypes: ["organization.created", "invitation.created"],
        active: true,
        createdBy: authUser.id,
        createdAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
        updatedAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
      },
    ],
  };
  const policy = {
    id: "45f96164-1e34-4282-a344-bf75216e010a",
    organizationId: baseOrganization.id,
    name: "Workspace member reads",
    description: "Baseline workspace member read policy",
    resourceType: "gatekeeper.members",
    action: "read",
    activeVersionId: "45f96164-1e34-4282-a344-bf75216e010b",
    createdBy: authUser.id,
    createdAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
    updatedAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
  };
  const policyVersion = {
    id: "45f96164-1e34-4282-a344-bf75216e010b",
    policyId: policy.id,
    version: 1,
    status: "published" as const,
    packageName: "gatekeeper.policies.workspace_members",
    regoSource:
      "package gatekeeper.policies.workspace_members\nimport rego.v1\nallow if true\n",
    tests: [],
    validationError: null,
    publishedAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
    createdBy: authUser.id,
    createdAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
    updatedAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
  };
  const policyList: PolicyListDto = {
    items: [policy],
  };
  const policyDetail: PolicyDetailDto = {
    policy,
    versions: [policyVersion],
  };
  const accessClient = {
    id: "45f96164-1e34-4282-a344-bf75216e010c",
    organizationId: baseOrganization.id,
    name: "CI evaluator",
    tokenPrefix: "gk_live_testtoken",
    lastUsedAt: null,
    revokedAt: null,
    createdBy: authUser.id,
    createdAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
    updatedAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
  };
  const policyBundle = {
    id: "45f96164-1e34-4282-a344-bf75216e010d",
    organizationId: baseOrganization.id,
    bundleVersion: 1,
    checksum: "bundle-checksum",
    etag: "sha256-bundle-checksum",
    createdAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
  };

  return {
    accessControlRepository: {
      listPolicies: vi.fn(async () => policyList),
      createPolicy: vi.fn(async (input) => ({
        ...policy,
        organizationId: input.organizationId,
        name: input.name,
        description: input.description ?? null,
        resourceType: input.resourceType,
        action: input.action,
        activeVersionId: null,
        createdBy: input.createdBy ?? null,
      })),
      findPolicyDetail: vi.fn(async () => policyDetail),
      findPolicyByTarget: vi.fn(async () => ({
        policy,
        version: policyVersion,
      })),
      createPolicyVersion: vi.fn(async (input) => ({
        ...policyVersion,
        id: "45f96164-1e34-4282-a344-bf75216e010e",
        policyId: input.policyId,
        status: "draft" as const,
        packageName: input.packageName,
        regoSource: input.regoSource,
        tests: input.tests,
        createdBy: input.createdBy ?? null,
        publishedAt: null,
      })),
      publishPolicyVersion: vi.fn(async () => ({
        policy,
        version: policyVersion,
      })),
      markPolicyVersionFailed: vi.fn(async () => undefined),
      rollbackPolicy: vi.fn(async () => ({
        policy,
        version: policyVersion,
      })),
      listPublishedPolicyVersions: vi.fn(async () => [
        {
          policy,
          version: policyVersion,
        },
      ]),
      createBundleArtifact: vi.fn(async () => policyBundle),
      getLatestBundleArtifact: vi.fn(async () => policyBundle),
      listAccessClients: vi.fn(async () => ({
        items: [accessClient],
      })),
      createAccessClient: vi.fn(async (input) => ({
        ...accessClient,
        organizationId: input.organizationId,
        name: input.name,
        tokenPrefix: input.tokenPrefix,
        createdBy: input.createdBy ?? null,
      })),
      findAccessClientByTokenHash: vi.fn(async () => accessClient),
      touchAccessClient: vi.fn(async () => undefined),
      revokeAccessClient: vi.fn(async () => true),
      appendDecisionLog: vi.fn(async () => undefined),
    },
    usersRepository: {
      hasAnyMembership: vi.fn(
        async () =>
          Boolean(currentAuthContext.organizationId) ||
          currentAuthContext.organizations.length > 0,
      ),
      findInvitationById: vi.fn(async (invitationId: string) =>
        invitationId === invitations[0]!.id
          ? {
              id: invitations[0]!.id,
              organizationId: invitations[0]!.organizationId,
              organizationName: baseOrganization.name,
              email: invitations[0]!.email,
              role: invitations[0]!.role,
              status: invitations[0]!.status,
              inviterId: invitations[0]!.inviterId!,
              inviterName: authUser.name,
              expiresAt: invitations[0]!.expiresAt,
            }
          : null,
      ),
      listOrganizationMembers: vi.fn(async () => members),
      listPendingInvitations: vi.fn(async () => invitations),
      listPendingInvitationsByEmail: vi.fn(async (email: string) =>
        invitations
          .filter(
            (invitation) =>
              invitation.status === "pending" &&
              invitation.email.toLowerCase() === email.trim().toLowerCase(),
          )
          .map((invitation) => ({
            id: invitation.id,
            email: invitation.email,
            role: invitation.role,
            status: invitation.status,
            expiresAt: invitation.expiresAt,
            organizationName: baseOrganization.name,
          })),
      ),
      ping: vi.fn(async () => true),
    },
    auditRepository: {
      appendAuditLog: vi.fn(async () => undefined),
      listOrganizationAuditLogs: vi.fn(async () => auditLogs),
    },
    webhookRepository: {
      listOrganizationWebhookEndpoints: vi.fn(async () => webhookEndpoints),
      createWebhookEndpoint: vi.fn(async (input) => ({
        id: "5fb74f26-86a4-4427-a09c-229d638d7d5d",
        organizationId: input.organizationId,
        url: input.url,
        eventTypes: input.eventTypes,
        active: true,
        createdBy: input.createdBy ?? null,
        createdAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
        updatedAt: new Date("2026-01-02T12:00:00.000Z").toISOString(),
      })),
      deleteWebhookEndpoint: vi.fn(async () => true),
      createWebhookDeliveriesForEvent: vi.fn(async () => []),
      findWebhookDeliveryById: vi.fn(async () => null),
      markWebhookDeliverySuccess: vi.fn(async () => undefined),
      markWebhookDeliveryFailure: vi.fn(async () => undefined),
    },
  };
};

const createTestApp = (repositories: {
  accessControlRepository: AccessControlRepository;
  auditRepository: AuditRepository;
  usersRepository: UsersRepository;
  webhookRepository: WebhookRepository;
}) => {
  const opaClient: OpaClient = {
    evaluate: vi.fn(async () => ({
      allowed: true,
      reason: "Allowed by test policy",
      policyId: null,
      policyVersionId: null,
      opaDecisionId: "opa-decision-1",
      latencyMs: 1,
    })),
    health: vi.fn(async () => true),
  };

  return createApp({
    env: loadApiEnv({
      DATABASE_URL: "postgres://postgres:postgres@localhost:5432/acme_platform",
    }),
    accessControlRepository: repositories.accessControlRepository,
    auditRepository: repositories.auditRepository,
    usersRepository: repositories.usersRepository,
    webhookRepository: repositories.webhookRepository,
    opaClient,
  });
};

describe("api routes", () => {
  let repositories: {
    accessControlRepository: AccessControlRepository;
    auditRepository: AuditRepository;
    usersRepository: UsersRepository;
    webhookRepository: WebhookRepository;
  };

  beforeEach(() => {
    repositories = createRepositories();
    currentAuthContext = authContext;
    createInvitationMock.mockReset();
    createInvitationMock.mockResolvedValue({
      id: "a079fe59-bcec-4ceb-a07b-dc0a439e0d76",
    });
    createOrganizationMock.mockReset();
    createOrganizationMock.mockResolvedValue({
      id: "58e7783f-8921-4dd3-81ed-cb82f37c1cd2",
    });
    acceptInvitationMock.mockReset();
    acceptInvitationMock.mockResolvedValue({
      id: "6a9d0f58-286f-4f69-9dd1-a8f44f1546f0",
    });
    setActiveOrganizationMock.mockReset();
    setActiveOrganizationMock.mockResolvedValue(undefined);
  });

  it("returns health metadata", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/health");
    const body = (await response.json()) as ApiResponse<HealthDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful health response");
    }
    expect(body.data.service).toBe("acme-api");
  });

  it("serves an OpenAPI document for the public API surface", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/openapi.json");
    const body = (await response.json()) as {
      openapi: string;
      info: {
        title: string;
        version: string;
      };
      servers?: Array<{
        url: string;
      }>;
      paths: Record<string, unknown>;
    };

    expect(response.status).toBe(200);
    expect(body.openapi).toBe("3.0.0");
    expect(body.info.title).toBe("Acme Platform API");
    expect(body.info.version).toBe(APP_VERSION);
    expect(body.servers).toEqual([{ url: "/api/v1" }]);
    expect(body.paths["/health"]).toBeDefined();
    expect(body.paths["/users"]).toBeUndefined();
    expect(body.paths["/webhooks"]).toBeUndefined();
    expect(body.paths["/logs-test"]).toBeUndefined();
    expect(body.paths["/error-test"]).toBeUndefined();
    expect(body.paths["/metrics"]).toBeUndefined();
  });

  it("serves Scalar docs for the public API surface", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/docs");
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(html).toContain("Acme Platform API");
    expect(html).toContain("/api/v1/openapi.json");
  });

  it("rejects unauthenticated access to the users workspace", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/users");
    const body = (await response.json()) as ApiResponse<never>;

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
  });

  it("returns the authenticated users workspace envelope", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/users", {
      headers: {
        cookie: "session=valid",
      },
    });
    const body = (await response.json()) as ApiResponse<UsersWorkspaceDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful users workspace response");
    }
    expect(body.data.members).toHaveLength(1);
    expect(body.data.viewer.user.email).toBe("ada@example.com");
  });

  it("returns the current user summary for authenticated requests", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/me", {
      headers: {
        cookie: "session=valid",
      },
    });

    const body = (await response.json()) as ApiResponse<CurrentUserDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful current-user response");
    }
    expect(body.data.role).toBe("owner");
  });

  it("returns onboarding state with pending invitations before workspace creation", async () => {
    currentAuthContext = {
      ...authContext,
      organizationId: null,
      organization: null,
      organizations: [],
      role: null,
      session: {
        ...authContext.session,
        activeOrganizationId: null,
      },
    };
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/onboarding", {
      headers: {
        cookie: "session=valid",
      },
    });
    const body = (await response.json()) as ApiResponse<OnboardingStateDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful onboarding response");
    }
    expect(body.data.nextStep).toBe("join-invitation");
    expect(body.data.canCreateWorkspace).toBe(true);
    expect(body.data.pendingInvitations).toHaveLength(1);
  });

  it("returns a public safe invitation preview", async () => {
    const app = createTestApp(repositories);

    const response = await app.request(
      "/api/v1/invitations/6a9d0f58-286f-4f69-9dd1-a8f44f1546f0/preview",
    );
    const body = (await response.json()) as ApiResponse<InvitationPreviewDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful invitation preview response");
    }
    expect(body.data.email).toBe(authUser.email);
    expect(body.data.organizationName).toBe(baseOrganization.name);
  });

  it("creates invitations with validated payloads and appends an audit log", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/invitations", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "session=valid",
      },
      body: JSON.stringify({
        email: "grace@example.com",
        role: "member",
      }),
    });

    const body =
      (await response.json()) as ApiResponse<CreateInvitationResultDto>;

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful invitation response");
    }
    expect(body.data.invitationId).toBe("a079fe59-bcec-4ceb-a07b-dc0a439e0d76");
    expect(repositories.auditRepository.appendAuditLog).toHaveBeenCalledTimes(
      1,
    );
    expect(repositories.auditRepository.appendAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "invitation.created",
        organizationId: baseOrganization.id,
        targetEmail: "grace@example.com",
      }),
    );
  });

  it("creates workspaces through the server-owned endpoint and appends an audit log", async () => {
    currentAuthContext = {
      ...authContext,
      organizationId: null,
      organization: null,
      organizations: [],
      role: null,
      session: {
        ...authContext.session,
        activeOrganizationId: null,
      },
    };
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/workspaces", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "session=valid",
      },
      body: JSON.stringify({
        name: "New Org",
        slug: "new-org",
      }),
    });

    const body =
      (await response.json()) as ApiResponse<CreateWorkspaceResultDto>;

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful workspace response");
    }
    expect(body.data.workspaceId).toBe("58e7783f-8921-4dd3-81ed-cb82f37c1cd2");
    expect(createOrganizationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          name: "New Org",
          slug: "new-org",
          keepCurrentActiveOrganization: false,
        },
      }),
    );
    expect(setActiveOrganizationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          organizationId: "58e7783f-8921-4dd3-81ed-cb82f37c1cd2",
        },
      }),
    );
    expect(repositories.auditRepository.appendAuditLog).toHaveBeenCalledTimes(
      1,
    );
    expect(repositories.auditRepository.appendAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "organization.created",
        organizationId: "58e7783f-8921-4dd3-81ed-cb82f37c1cd2",
      }),
    );
  });

  it("blocks workspace creation when the user already has a membership", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/workspaces", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "session=valid",
      },
      body: JSON.stringify({
        name: "Another Org",
        slug: "another-org",
      }),
    });
    const body = (await response.json()) as ApiResponse<never>;

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(createOrganizationMock).not.toHaveBeenCalled();
  });

  it("accepts invitations through the server-owned endpoint and appends an audit log", async () => {
    currentAuthContext = {
      ...authContext,
      organizationId: null,
      organization: null,
      organizations: [],
      role: null,
      session: {
        ...authContext.session,
        activeOrganizationId: null,
      },
    };
    const app = createTestApp(repositories);

    const response = await app.request(
      "/api/v1/invitations/6a9d0f58-286f-4f69-9dd1-a8f44f1546f0/accept",
      {
        method: "POST",
        headers: {
          cookie: "session=valid",
        },
      },
    );

    const body =
      (await response.json()) as ApiResponse<AcceptInvitationResultDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful invitation acceptance response");
    }
    expect(body.data.organizationId).toBe(baseOrganization.id);
    expect(acceptInvitationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          invitationId: "6a9d0f58-286f-4f69-9dd1-a8f44f1546f0",
        },
      }),
    );
    expect(setActiveOrganizationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          organizationId: baseOrganization.id,
        },
      }),
    );
    expect(repositories.auditRepository.appendAuditLog).toHaveBeenCalledTimes(
      1,
    );
    expect(repositories.auditRepository.appendAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "invitation.accepted",
        organizationId: baseOrganization.id,
        targetEmail: authUser.email,
      }),
    );
  });

  it("rejects invitation acceptance when the signed-in email does not match the invite", async () => {
    currentAuthContext = {
      ...authContext,
      user: {
        ...authUser,
        email: "wrong@example.com",
      },
      organizationId: null,
      organization: null,
      organizations: [],
      role: null,
      session: {
        ...authContext.session,
        activeOrganizationId: null,
      },
    };
    const app = createTestApp(repositories);

    const response = await app.request(
      "/api/v1/invitations/6a9d0f58-286f-4f69-9dd1-a8f44f1546f0/accept",
      {
        method: "POST",
        headers: {
          cookie: "session=valid",
        },
      },
    );
    const body = (await response.json()) as ApiResponse<never>;

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(acceptInvitationMock).not.toHaveBeenCalled();
    expect(repositories.auditRepository.appendAuditLog).not.toHaveBeenCalled();
  });

  it("returns a conflict when Better Auth reports an existing invitation without writing an audit row", async () => {
    createInvitationMock.mockRejectedValueOnce({
      message: "User is already invited to this organization",
      statusCode: 400,
      body: {
        code: "USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION",
        message: "User is already invited to this organization",
      },
    });

    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/invitations", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "session=valid",
      },
      body: JSON.stringify({
        email: "grace@example.com",
        role: "member",
      }),
    });
    const body = (await response.json()) as ApiResponse<never>;

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(repositories.auditRepository.appendAuditLog).not.toHaveBeenCalled();
    if (body.success) {
      throw new Error("Expected an error response");
    }
    expect(body.error.code).toBe("CONFLICT");
    expect(body.error.message).toBe(
      "User is already invited to this organization",
    );
  });

  it("returns newest-first audit logs for owners and admins", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/audit-logs?limit=25", {
      headers: {
        cookie: "session=valid",
      },
    });
    const body = (await response.json()) as ApiResponse<AuditLogListDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful audit response");
    }
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0]?.eventType).toBe("invitation.created");
    expect(
      repositories.auditRepository.listOrganizationAuditLogs,
    ).toHaveBeenCalledWith(baseOrganization.id, 25);
  });

  it("lists webhook endpoints for owners and admins", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/webhooks", {
      headers: {
        cookie: "session=valid",
      },
    });
    const body = (await response.json()) as ApiResponse<WebhookEndpointListDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful webhook list response");
    }
    expect(body.data.items).toHaveLength(1);
    expect(
      repositories.webhookRepository.listOrganizationWebhookEndpoints,
    ).toHaveBeenCalledWith(baseOrganization.id);
  });

  it("creates webhook endpoints and returns the signing secret once", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/webhooks", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "session=valid",
      },
      body: JSON.stringify({
        url: "https://example.com/webhooks/acme",
        eventTypes: ["organization.created", "invitation.created"],
      }),
    });
    const body =
      (await response.json()) as ApiResponse<CreateWebhookEndpointResultDto>;

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful webhook create response");
    }
    expect(body.data.endpoint.url).toBe("https://example.com/webhooks/acme");
    expect(body.data.secret).toMatch(/^acme_whsec_/);
    expect(
      repositories.webhookRepository.createWebhookEndpoint,
    ).toHaveBeenCalledTimes(1);
  });

  it("deletes webhook endpoints for owners and admins", async () => {
    const app = createTestApp(repositories);

    const response = await app.request(
      "/api/v1/webhooks/2d2dbf71-83df-4a9c-9f4e-b525857a7e60",
      {
        method: "DELETE",
        headers: {
          cookie: "session=valid",
        },
      },
    );
    const body =
      (await response.json()) as ApiResponse<DeleteWebhookEndpointResultDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful webhook delete response");
    }
    expect(body.data.endpointId).toBe("2d2dbf71-83df-4a9c-9f4e-b525857a7e60");
    expect(
      repositories.webhookRepository.deleteWebhookEndpoint,
    ).toHaveBeenCalledWith(
      baseOrganization.id,
      "2d2dbf71-83df-4a9c-9f4e-b525857a7e60",
    );
  });

  it("lists access policies for owners and admins", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/policies", {
      headers: {
        cookie: "session=valid",
      },
    });
    const body = (await response.json()) as ApiResponse<PolicyListDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful policy list response");
    }
    expect(body.data.items[0]?.resourceType).toBe("gatekeeper.members");
    expect(
      repositories.accessControlRepository.listPolicies,
    ).toHaveBeenCalledWith(baseOrganization.id);
  });

  it("creates access policies with raw Rego versions", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/policies", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "session=valid",
      },
      body: JSON.stringify({
        name: "Audit readers",
        resourceType: "gatekeeper.audit_logs",
        action: "read",
        regoSource:
          "package gatekeeper.policies.audit_readers\nimport rego.v1\nallow if true\n",
      }),
    });
    const body = (await response.json()) as ApiResponse<PolicyDetailDto>;

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful policy create response");
    }
    expect(body.data.policy.name).toBe("Audit readers");
    expect(
      repositories.accessControlRepository.createPolicyVersion,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        packageName: "gatekeeper.policies.audit_readers",
      }),
    );
  });

  it("creates service access clients and returns the token once", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/access-clients", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "session=valid",
      },
      body: JSON.stringify({
        name: "CI evaluator",
      }),
    });
    const body =
      (await response.json()) as ApiResponse<CreateAccessClientResultDto>;

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful access client response");
    }
    expect(body.data.token).toMatch(/^gk_live_/);
    expect(body.data.client.tokenPrefix).toMatch(/^gk_live_/);
  });

  it("evaluates access decisions with service client bearer tokens", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/decisions", {
      method: "POST",
      headers: {
        authorization: "Bearer gk_live_test_token",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        organizationId: baseOrganization.id,
        subject: {
          id: authUser.id,
          role: "owner",
          email: authUser.email,
          attributes: {},
        },
        resource: {
          type: "gatekeeper.members",
          id: baseOrganization.id,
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
      }),
    });
    const body =
      (await response.json()) as ApiResponse<AccessDecisionResultDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful decision response");
    }
    expect(body.data.allowed).toBe(true);
    expect(
      repositories.accessControlRepository.appendDecisionLog,
    ).toHaveBeenCalled();
    expect(
      repositories.accessControlRepository.touchAccessClient,
    ).toHaveBeenCalled();
  });

  it("serves the OPA bundle only with the configured bearer token", async () => {
    const app = createTestApp(repositories);

    const unauthorizedResponse = await app.request(
      "/api/v1/opa/bundles/latest",
    );
    expect(unauthorizedResponse.status).toBe(401);

    const response = await app.request("/api/v1/opa/bundles/latest", {
      headers: {
        authorization: "Bearer local-opa-bundle-token",
      },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/gzip");
    expect(response.headers.get("etag")).toMatch(/^sha256-/);
  });

  it("hides invitation data for member-only workspaces", async () => {
    currentAuthContext = {
      ...authContext,
      role: "member",
    };

    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/users", {
      headers: {
        cookie: "session=valid",
      },
    });
    const body = (await response.json()) as ApiResponse<UsersWorkspaceDto>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    if (!body.success) {
      throw new Error("Expected a successful users workspace response");
    }
    expect(body.data.viewer.role).toBe("member");
    expect(body.data.invitations).toHaveLength(0);
  });

  it("rejects invitation creation for member workspaces", async () => {
    currentAuthContext = {
      ...authContext,
      role: "member",
    };

    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/invitations", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "session=valid",
      },
      body: JSON.stringify({
        email: "grace@example.com",
        role: "member",
      }),
    });
    const body = (await response.json()) as ApiResponse<never>;

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
  });

  it("rejects audit log access for member workspaces", async () => {
    currentAuthContext = {
      ...authContext,
      role: "member",
    };

    const app = createTestApp(repositories);
    const response = await app.request("/api/v1/audit-logs?limit=25", {
      headers: {
        cookie: "session=valid",
      },
    });
    const body = (await response.json()) as ApiResponse<never>;

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
  });

  it("rejects webhook access for member workspaces", async () => {
    currentAuthContext = {
      ...authContext,
      role: "member",
    };

    const app = createTestApp(repositories);
    const response = await app.request("/api/v1/webhooks", {
      headers: {
        cookie: "session=valid",
      },
    });
    const body = (await response.json()) as ApiResponse<never>;

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
  });

  it("returns structured errors for the error-test route", async () => {
    const app = createTestApp(repositories);

    const response = await app.request("/api/v1/error-test");
    const body = (await response.json()) as ApiResponse<never>;

    expect(response.status).toBe(500);
    expect(body.success).toBe(false);
    if (body.success) {
      throw new Error("Expected an error response");
    }
    expect(body.error.code).toBe("INTERNAL_ERROR");
  });
});
