import { canManageMembers, type ResolvedAuthContext } from "@acme/auth";
import type {
  AccessControlRepository,
  AuditRepository,
  WebhookRepository,
} from "@acme/db";
import type { ServerFeatureFlags } from "@acme/config";
import { recordOrganizationAccessEvent } from "@acme/jobs";
import type {
  AccessClientDto,
  AccessClientListDto,
  AccessDecisionInput,
  AccessDecisionResultDto,
  CreateAccessClientInput,
  CreateAccessClientResultDto,
  CreatePolicyInput,
  CreatePolicyVersionInput,
  DeleteAccessClientResultDto,
  PolicyDetailDto,
  PolicyListDto,
  PolicyVersionDto,
  PublishPolicyVersionResultDto,
  RollbackPolicyResultDto,
} from "@acme/shared";
import {
  AccessDecisionInputSchema,
  AccessDecisionResultDtoSchema,
} from "@acme/shared";

import {
  generateAccessClientToken,
  getAccessClientTokenPrefix,
  hashAccessClientToken,
} from "../lib/access-clients";
import { AppError } from "../lib/http";
import {
  observeAccessDecision,
  observeOpaHealth,
  observePolicyBundlePublish,
} from "../lib/metrics";
import { buildOpaBundle, validateRegoModule } from "../lib/opa-bundle";
import type { OpaClient } from "../lib/opa-client";

type PolicyBundlePayload = {
  content: Buffer;
  checksum: string;
  etag: string;
};

type DecisionCaller =
  | {
      kind: "user";
      authContext: ResolvedAuthContext;
    }
  | {
      kind: "client";
      client: AccessClientDto;
    };

type AuditRequestMetadata = {
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
};

const isUuid = (value: string | null | undefined): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );

const normalizeOptionalUuid = (
  value: string | null | undefined,
): string | null => (isUuid(value) ? value : null);

const toPolicyBundleDto = (bundle: {
  id: string;
  organizationId: string;
  bundleVersion: number;
  checksum: string;
  etag: string;
  createdAt: string;
}) => ({
  id: bundle.id,
  organizationId: bundle.organizationId,
  bundleVersion: bundle.bundleVersion,
  checksum: bundle.checksum,
  etag: bundle.etag,
  createdAt: bundle.createdAt,
});

const ensureOrganizationManager = (
  authContext: ResolvedAuthContext,
  message: string,
): string => {
  if (!authContext.organizationId) {
    throw new AppError(403, "FORBIDDEN", "An active organization is required");
  }

  if (!canManageMembers(authContext.role)) {
    throw new AppError(403, "FORBIDDEN", message);
  }

  return authContext.organizationId;
};

const normalizePolicyText = (value: string): string => value.trim();

const createDecisionLogResult = (input: {
  allowed: boolean;
  reason: string;
  policyId?: string | null;
  policyVersionId?: string | null;
  opaLatencyMs: number;
}): AccessDecisionResultDto =>
  AccessDecisionResultDtoSchema.parse({
    allowed: input.allowed,
    reason: input.reason,
    decisionId: crypto.randomUUID(),
    policyId: normalizeOptionalUuid(input.policyId),
    policyVersionId: normalizeOptionalUuid(input.policyVersionId),
    evaluatedAt: new Date().toISOString(),
    opaLatencyMs: input.opaLatencyMs,
  });

export class PolicyService {
  constructor(
    private readonly accessControlRepository: AccessControlRepository,
    private readonly auditRepository: AuditRepository,
    private readonly webhookRepository: WebhookRepository,
    private readonly featureFlags: ServerFeatureFlags,
    private readonly opaClient: OpaClient,
  ) {}

  async listPolicies(authContext: ResolvedAuthContext): Promise<PolicyListDto> {
    const organizationId = ensureOrganizationManager(
      authContext,
      "Only owners and admins can view access policies",
    );

    return this.accessControlRepository.listPolicies(organizationId);
  }

  async createPolicy(
    authContext: ResolvedAuthContext,
    input: CreatePolicyInput,
    auditRequestMetadata: AuditRequestMetadata,
  ): Promise<PolicyDetailDto> {
    const organizationId = ensureOrganizationManager(
      authContext,
      "Only owners and admins can create access policies",
    );
    const regoSource = normalizePolicyText(input.regoSource);
    const { packageName } = validateRegoModule(regoSource);
    const policy = await this.accessControlRepository.createPolicy({
      organizationId,
      name: input.name,
      description: input.description ?? null,
      resourceType: input.resourceType,
      action: input.action,
      createdBy: authContext.user.id,
    });
    const version = await this.accessControlRepository.createPolicyVersion({
      policyId: policy.id,
      packageName,
      regoSource,
      tests: input.tests,
      createdBy: authContext.user.id,
    });

    await this.recordLifecycleEvent({
      authContext,
      eventType: "policy.created",
      auditRequestMetadata,
      metadata: {
        policyId: policy.id,
        policyVersionId: version.id,
        resourceType: policy.resourceType,
        action: policy.action,
      },
    });

    return {
      policy,
      versions: [version],
    };
  }

  async getPolicy(
    authContext: ResolvedAuthContext,
    policyId: string,
  ): Promise<PolicyDetailDto> {
    const organizationId = ensureOrganizationManager(
      authContext,
      "Only owners and admins can view access policies",
    );
    const policy = await this.accessControlRepository.findPolicyDetail(
      organizationId,
      policyId,
    );

    if (!policy) {
      throw new AppError(404, "NOT_FOUND", "Policy not found");
    }

    return policy;
  }

  async createPolicyVersion(
    authContext: ResolvedAuthContext,
    policyId: string,
    input: CreatePolicyVersionInput,
    auditRequestMetadata: AuditRequestMetadata,
  ): Promise<PolicyVersionDto> {
    const organizationId = ensureOrganizationManager(
      authContext,
      "Only owners and admins can create policy versions",
    );
    const policy = await this.accessControlRepository.findPolicyDetail(
      organizationId,
      policyId,
    );

    if (!policy) {
      throw new AppError(404, "NOT_FOUND", "Policy not found");
    }

    const regoSource = normalizePolicyText(input.regoSource);
    const { packageName } = validateRegoModule(regoSource);
    const version = await this.accessControlRepository.createPolicyVersion({
      policyId,
      packageName,
      regoSource,
      tests: input.tests,
      createdBy: authContext.user.id,
    });

    await this.recordLifecycleEvent({
      authContext,
      eventType: "policy.version.created",
      auditRequestMetadata,
      metadata: {
        policyId,
        policyVersionId: version.id,
        version: version.version,
      },
    });

    return version;
  }

  async publishPolicyVersion(
    authContext: ResolvedAuthContext,
    policyId: string,
    versionId: string,
    auditRequestMetadata: AuditRequestMetadata,
  ): Promise<PublishPolicyVersionResultDto> {
    const organizationId = ensureOrganizationManager(
      authContext,
      "Only owners and admins can publish policy versions",
    );
    const published = await this.accessControlRepository.publishPolicyVersion(
      organizationId,
      policyId,
      versionId,
    );

    if (!published) {
      throw new AppError(404, "NOT_FOUND", "Policy version not found");
    }

    const bundle = await this.publishBundleArtifact(organizationId);
    await this.recordLifecycleEvent({
      authContext,
      eventType: "policy.version.published",
      auditRequestMetadata,
      metadata: {
        policyId,
        policyVersionId: versionId,
        bundleId: bundle.id,
        bundleVersion: bundle.bundleVersion,
      },
    });

    return {
      policy: published.policy,
      version: published.version,
      bundle: toPolicyBundleDto(bundle),
    };
  }

  async rollbackPolicy(
    authContext: ResolvedAuthContext,
    policyId: string,
    auditRequestMetadata: AuditRequestMetadata,
  ): Promise<RollbackPolicyResultDto> {
    const organizationId = ensureOrganizationManager(
      authContext,
      "Only owners and admins can rollback policy versions",
    );
    const rolledBack = await this.accessControlRepository.rollbackPolicy(
      organizationId,
      policyId,
    );

    if (!rolledBack) {
      throw new AppError(
        409,
        "CONFLICT",
        "No archived policy version is available to rollback",
      );
    }

    const bundle = await this.publishBundleArtifact(organizationId);
    await this.recordLifecycleEvent({
      authContext,
      eventType: "policy.rollback",
      auditRequestMetadata,
      metadata: {
        policyId,
        policyVersionId: rolledBack.version.id,
        bundleId: bundle.id,
        bundleVersion: bundle.bundleVersion,
      },
    });

    return {
      policy: rolledBack.policy,
      version: rolledBack.version,
      bundle: toPolicyBundleDto(bundle),
    };
  }

  async listAccessClients(
    authContext: ResolvedAuthContext,
  ): Promise<AccessClientListDto> {
    const organizationId = ensureOrganizationManager(
      authContext,
      "Only owners and admins can manage access clients",
    );

    return this.accessControlRepository.listAccessClients(organizationId);
  }

  async createAccessClient(
    authContext: ResolvedAuthContext,
    input: CreateAccessClientInput,
    auditRequestMetadata: AuditRequestMetadata,
  ): Promise<CreateAccessClientResultDto> {
    const organizationId = ensureOrganizationManager(
      authContext,
      "Only owners and admins can manage access clients",
    );
    const token = generateAccessClientToken();
    const client = await this.accessControlRepository.createAccessClient({
      organizationId,
      name: input.name,
      tokenHash: hashAccessClientToken(token),
      tokenPrefix: getAccessClientTokenPrefix(token),
      createdBy: authContext.user.id,
    });

    await this.recordLifecycleEvent({
      authContext,
      eventType: "access-client.created",
      auditRequestMetadata,
      metadata: {
        clientId: client.id,
        clientName: client.name,
      },
    });

    return {
      client,
      token,
    };
  }

  async revokeAccessClient(
    authContext: ResolvedAuthContext,
    clientId: string,
    auditRequestMetadata: AuditRequestMetadata,
  ): Promise<DeleteAccessClientResultDto> {
    const organizationId = ensureOrganizationManager(
      authContext,
      "Only owners and admins can manage access clients",
    );
    const revoked = await this.accessControlRepository.revokeAccessClient(
      organizationId,
      clientId,
    );

    if (!revoked) {
      throw new AppError(404, "NOT_FOUND", "Access client not found");
    }

    await this.recordLifecycleEvent({
      authContext,
      eventType: "access-client.revoked",
      auditRequestMetadata,
      metadata: {
        clientId,
      },
    });

    return {
      clientId,
    };
  }

  async resolveAccessClient(token: string): Promise<AccessClientDto | null> {
    const client =
      await this.accessControlRepository.findAccessClientByTokenHash(
        hashAccessClientToken(token),
      );

    if (client) {
      await this.accessControlRepository.touchAccessClient(client.id);
    }

    return client;
  }

  async evaluateDecision(
    input: AccessDecisionInput,
    caller: DecisionCaller,
  ): Promise<AccessDecisionResultDto> {
    const parsedInput = AccessDecisionInputSchema.parse(input);

    if (
      caller.kind === "client" &&
      caller.client.organizationId !== parsedInput.organizationId
    ) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Access client cannot evaluate another organization",
      );
    }

    if (caller.kind === "user") {
      if (caller.authContext.organizationId !== parsedInput.organizationId) {
        throw new AppError(
          403,
          "FORBIDDEN",
          "User cannot evaluate another organization",
        );
      }

      if (!canManageMembers(caller.authContext.role)) {
        throw new AppError(
          403,
          "FORBIDDEN",
          "Only owners and admins can evaluate decisions",
        );
      }
    }

    return this.evaluateTrustedDecision(parsedInput);
  }

  async evaluateTrustedDecision(
    input: AccessDecisionInput,
  ): Promise<AccessDecisionResultDto> {
    try {
      const opaDecision = await this.opaClient.evaluate(input);
      const decision = createDecisionLogResult({
        allowed: opaDecision.allowed,
        reason: opaDecision.reason,
        policyId: opaDecision.policyId,
        policyVersionId: opaDecision.policyVersionId,
        opaLatencyMs: opaDecision.latencyMs,
      });

      await this.accessControlRepository.appendDecisionLog({
        decision,
        input,
        policyId: opaDecision.policyId,
        policyVersionId: opaDecision.policyVersionId,
        opaDecisionId: opaDecision.opaDecisionId,
      });
      observeAccessDecision({
        allowed: decision.allowed,
        source: decision.policyId
          ? "opa"
          : decision.allowed
            ? "baseline"
            : "none",
        latency: decision.opaLatencyMs,
      });

      return decision;
    } catch (error) {
      const decision = createDecisionLogResult({
        allowed: false,
        reason: "OPA policy engine is unavailable",
        opaLatencyMs: 0,
      });

      await this.accessControlRepository.appendDecisionLog({
        decision,
        input,
        evaluationError: error instanceof Error ? error.message : String(error),
      });
      observeAccessDecision({
        allowed: false,
        source: "error",
        latency: 0,
      });

      throw new AppError(503, "SERVICE_UNAVAILABLE", decision.reason);
    }
  }

  async getLatestBundle(): Promise<PolicyBundlePayload> {
    const publishedPolicies =
      await this.accessControlRepository.listPublishedPolicyVersions();
    return buildOpaBundle(publishedPolicies);
  }

  async checkOpaHealth(): Promise<boolean> {
    const healthy = await this.opaClient.health();
    observeOpaHealth(healthy ? "healthy" : "unhealthy");
    return healthy;
  }

  private async publishBundleArtifact(organizationId: string) {
    try {
      const bundle = await this.getLatestBundle();
      const artifact = await this.accessControlRepository.createBundleArtifact({
        organizationId,
        checksum: bundle.checksum,
        etag: bundle.etag,
      });

      observePolicyBundlePublish("success");
      return artifact;
    } catch (error) {
      observePolicyBundlePublish("failure");
      throw error;
    }
  }

  private async recordLifecycleEvent({
    authContext,
    eventType,
    auditRequestMetadata,
    metadata,
  }: {
    authContext: ResolvedAuthContext;
    eventType:
      | "policy.created"
      | "policy.version.created"
      | "policy.version.published"
      | "policy.rollback"
      | "access-client.created"
      | "access-client.revoked";
    auditRequestMetadata: AuditRequestMetadata;
    metadata: Record<string, unknown>;
  }): Promise<void> {
    if (!authContext.organizationId) {
      return;
    }

    await recordOrganizationAccessEvent({
      auditRepository: this.auditRepository,
      webhookRepository: this.webhookRepository,
      featureFlags: this.featureFlags,
      event: {
        organizationId: authContext.organizationId,
        eventType,
        auditLog: {
          organizationId: authContext.organizationId,
          eventType,
          actorUserId: authContext.user.id,
          actorRole: authContext.role,
          requestId: auditRequestMetadata.requestId ?? null,
          ipAddress: auditRequestMetadata.ipAddress ?? null,
          userAgent: auditRequestMetadata.userAgent ?? null,
          metadata,
        },
        webhookPayload: {
          occurredAt: new Date().toISOString(),
          organizationId: authContext.organizationId,
          eventType,
          actor: {
            userId: authContext.user.id,
            role: authContext.role,
          },
          target: {},
          metadata,
        },
      },
    });
  }
}

export const toDecisionInputForAuthContext = ({
  authContext,
  requestId,
  ipAddress,
  userAgent,
  method,
  path,
  resourceType,
  resourceId,
  action,
  resourceOwnerId,
  resourceAttributes,
}: {
  authContext: ResolvedAuthContext;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  method?: string | null;
  path?: string | null;
  resourceType: string;
  resourceId?: string | null;
  action: string;
  resourceOwnerId?: string | null;
  resourceAttributes?: Record<string, unknown>;
}): AccessDecisionInput => {
  if (!authContext.organizationId) {
    throw new AppError(403, "FORBIDDEN", "An active organization is required");
  }

  return AccessDecisionInputSchema.parse({
    organizationId: authContext.organizationId,
    subject: {
      id: authContext.user.id,
      role: authContext.role,
      email: authContext.user.email,
      attributes: {
        organizationId: authContext.organizationId,
      },
    },
    resource: {
      type: resourceType,
      id: resourceId ?? authContext.organizationId,
      ownerId: resourceOwnerId ?? null,
      attributes: resourceAttributes ?? {},
    },
    action,
    context: {
      requestId: requestId ?? null,
      timestamp: new Date().toISOString(),
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
      method: method ?? null,
      path: path ?? null,
      attributes: {},
    },
  });
};
