import { and, desc, eq, isNull, sql } from "drizzle-orm";

import type {
  AccessClientDto,
  AccessClientListDto,
  AccessDecisionInput,
  AccessDecisionResultDto,
  PolicyDetailDto,
  PolicyDto,
  PolicyListDto,
  PolicyVersionDto,
  PolicyVersionStatus,
} from "@acme/shared";

import { getDb } from "../client";
import {
  accessClients,
  accessDecisionLogs,
  accessPolicies,
  accessPolicyBundles,
  accessPolicyVersions,
} from "../schema";

export type PolicyBundleRecord = {
  id: string;
  organizationId: string;
  bundleVersion: number;
  checksum: string;
  etag: string;
  createdAt: string;
};

export type PublishedPolicyVersionRecord = {
  policy: PolicyDto;
  version: PolicyVersionDto;
};

export type CreatePolicyRecordInput = {
  organizationId: string;
  name: string;
  description?: string | null;
  resourceType: string;
  action: string;
  createdBy?: string | null;
};

export type CreatePolicyVersionRecordInput = {
  policyId: string;
  packageName: string;
  regoSource: string;
  tests: unknown[];
  createdBy?: string | null;
};

export type CreateAccessClientRecordInput = {
  organizationId: string;
  name: string;
  tokenHash: string;
  tokenPrefix: string;
  createdBy?: string | null;
};

export type AppendDecisionLogInput = {
  decision: AccessDecisionResultDto;
  input: AccessDecisionInput;
  policyId?: string | null;
  policyVersionId?: string | null;
  opaDecisionId?: string | null;
  evaluationError?: string | null;
};

export interface AccessControlRepository {
  listPolicies(organizationId: string): Promise<PolicyListDto>;
  createPolicy(input: CreatePolicyRecordInput): Promise<PolicyDto>;
  findPolicyDetail(
    organizationId: string,
    policyId: string,
  ): Promise<PolicyDetailDto | null>;
  findPolicyByTarget(
    organizationId: string,
    resourceType: string,
    action: string,
  ): Promise<PublishedPolicyVersionRecord | null>;
  createPolicyVersion(
    input: CreatePolicyVersionRecordInput,
  ): Promise<PolicyVersionDto>;
  publishPolicyVersion(
    organizationId: string,
    policyId: string,
    versionId: string,
  ): Promise<PublishedPolicyVersionRecord | null>;
  markPolicyVersionFailed(
    policyId: string,
    versionId: string,
    error: string,
  ): Promise<void>;
  rollbackPolicy(
    organizationId: string,
    policyId: string,
  ): Promise<PublishedPolicyVersionRecord | null>;
  listPublishedPolicyVersions(): Promise<PublishedPolicyVersionRecord[]>;
  createBundleArtifact(input: {
    organizationId: string;
    checksum: string;
    etag: string;
  }): Promise<PolicyBundleRecord>;
  getLatestBundleArtifact(
    organizationId?: string,
  ): Promise<PolicyBundleRecord | null>;
  listAccessClients(organizationId: string): Promise<AccessClientListDto>;
  createAccessClient(
    input: CreateAccessClientRecordInput,
  ): Promise<AccessClientDto>;
  findAccessClientByTokenHash(
    tokenHash: string,
  ): Promise<AccessClientDto | null>;
  touchAccessClient(clientId: string): Promise<void>;
  revokeAccessClient(
    organizationId: string,
    clientId: string,
  ): Promise<boolean>;
  appendDecisionLog(input: AppendDecisionLogInput): Promise<void>;
}

const toIsoString = (value: Date | string | null): string | null =>
  value === null
    ? null
    : value instanceof Date
      ? value.toISOString()
      : new Date(value).toISOString();

const parsePolicyVersionStatus = (value: string): PolicyVersionStatus => {
  if (value === "published" || value === "archived" || value === "failed") {
    return value;
  }

  return "draft";
};

const toPolicyDto = (
  record: typeof accessPolicies.$inferSelect,
): PolicyDto => ({
  id: record.id,
  organizationId: record.organizationId,
  name: record.name,
  description: record.description ?? null,
  resourceType: record.resourceType,
  action: record.action,
  activeVersionId: record.activeVersionId ?? null,
  createdBy: record.createdBy ?? null,
  createdAt: record.createdAt.toISOString(),
  updatedAt: record.updatedAt.toISOString(),
});

const toPolicyVersionDto = (
  record: typeof accessPolicyVersions.$inferSelect,
): PolicyVersionDto => ({
  id: record.id,
  policyId: record.policyId,
  version: record.version,
  status: parsePolicyVersionStatus(record.status),
  packageName: record.packageName,
  regoSource: record.regoSource,
  tests: Array.isArray(record.tests) ? record.tests : [],
  validationError: record.validationError ?? null,
  publishedAt: toIsoString(record.publishedAt),
  createdBy: record.createdBy ?? null,
  createdAt: record.createdAt.toISOString(),
  updatedAt: record.updatedAt.toISOString(),
});

const toAccessClientDto = (
  record: typeof accessClients.$inferSelect,
): AccessClientDto => ({
  id: record.id,
  organizationId: record.organizationId,
  name: record.name,
  tokenPrefix: record.tokenPrefix,
  lastUsedAt: toIsoString(record.lastUsedAt),
  revokedAt: toIsoString(record.revokedAt),
  createdBy: record.createdBy ?? null,
  createdAt: record.createdAt.toISOString(),
  updatedAt: record.updatedAt.toISOString(),
});

const toPolicyBundleRecord = (
  record: typeof accessPolicyBundles.$inferSelect,
): PolicyBundleRecord => ({
  id: record.id,
  organizationId: record.organizationId,
  bundleVersion: record.bundleVersion,
  checksum: record.checksum,
  etag: record.etag,
  createdAt: record.createdAt.toISOString(),
});

const getNextPolicyVersion = async (policyId: string): Promise<number> => {
  const database = getDb();
  const [row] = await database
    .select({
      nextVersion: sql<number>`coalesce(max(${accessPolicyVersions.version}), 0) + 1`,
    })
    .from(accessPolicyVersions)
    .where(eq(accessPolicyVersions.policyId, policyId));

  return Number(row?.nextVersion ?? 1);
};

export const createAccessControlRepository = (): AccessControlRepository => ({
  async listPolicies(organizationId) {
    const database = getDb();
    const rows = await database
      .select()
      .from(accessPolicies)
      .where(eq(accessPolicies.organizationId, organizationId))
      .orderBy(desc(accessPolicies.updatedAt));

    return {
      items: rows.map(toPolicyDto),
    };
  },

  async createPolicy(input) {
    const database = getDb();
    const [created] = await database
      .insert(accessPolicies)
      .values({
        organizationId: input.organizationId,
        name: input.name,
        description: input.description ?? null,
        resourceType: input.resourceType,
        action: input.action,
        createdBy: input.createdBy ?? null,
      })
      .returning();

    if (!created) {
      throw new Error("Policy creation returned no row.");
    }

    return toPolicyDto(created);
  },

  async findPolicyDetail(organizationId, policyId) {
    const database = getDb();
    const [policy] = await database
      .select()
      .from(accessPolicies)
      .where(
        and(
          eq(accessPolicies.organizationId, organizationId),
          eq(accessPolicies.id, policyId),
        ),
      )
      .limit(1);

    if (!policy) {
      return null;
    }

    const versions = await database
      .select()
      .from(accessPolicyVersions)
      .where(eq(accessPolicyVersions.policyId, policyId))
      .orderBy(desc(accessPolicyVersions.version));

    return {
      policy: toPolicyDto(policy),
      versions: versions.map(toPolicyVersionDto),
    };
  },

  async findPolicyByTarget(organizationId, resourceType, action) {
    const database = getDb();
    const [row] = await database
      .select({
        policy: accessPolicies,
        version: accessPolicyVersions,
      })
      .from(accessPolicies)
      .innerJoin(
        accessPolicyVersions,
        eq(accessPolicies.activeVersionId, accessPolicyVersions.id),
      )
      .where(
        and(
          eq(accessPolicies.organizationId, organizationId),
          eq(accessPolicies.resourceType, resourceType),
          eq(accessPolicies.action, action),
          eq(accessPolicyVersions.status, "published"),
        ),
      )
      .limit(1);

    return row
      ? {
          policy: toPolicyDto(row.policy),
          version: toPolicyVersionDto(row.version),
        }
      : null;
  },

  async createPolicyVersion(input) {
    const database = getDb();
    const nextVersion = await getNextPolicyVersion(input.policyId);
    const [created] = await database
      .insert(accessPolicyVersions)
      .values({
        policyId: input.policyId,
        version: nextVersion,
        packageName: input.packageName,
        regoSource: input.regoSource,
        tests: input.tests,
        createdBy: input.createdBy ?? null,
      })
      .returning();

    if (!created) {
      throw new Error("Policy version creation returned no row.");
    }

    return toPolicyVersionDto(created);
  },

  async publishPolicyVersion(organizationId, policyId, versionId) {
    const database = getDb();

    return database.transaction(async (tx) => {
      const [policy] = await tx
        .select()
        .from(accessPolicies)
        .where(
          and(
            eq(accessPolicies.organizationId, organizationId),
            eq(accessPolicies.id, policyId),
          ),
        )
        .limit(1);

      if (!policy) {
        return null;
      }

      const [version] = await tx
        .select()
        .from(accessPolicyVersions)
        .where(
          and(
            eq(accessPolicyVersions.policyId, policyId),
            eq(accessPolicyVersions.id, versionId),
          ),
        )
        .limit(1);

      if (!version) {
        return null;
      }

      await tx
        .update(accessPolicyVersions)
        .set({
          status: "archived",
        })
        .where(
          and(
            eq(accessPolicyVersions.policyId, policyId),
            eq(accessPolicyVersions.status, "published"),
          ),
        );

      const [publishedVersion] = await tx
        .update(accessPolicyVersions)
        .set({
          status: "published",
          validationError: null,
          publishedAt: new Date(),
        })
        .where(eq(accessPolicyVersions.id, versionId))
        .returning();

      const [updatedPolicy] = await tx
        .update(accessPolicies)
        .set({
          activeVersionId: versionId,
        })
        .where(eq(accessPolicies.id, policyId))
        .returning();

      if (!publishedVersion || !updatedPolicy) {
        return null;
      }

      return {
        policy: toPolicyDto(updatedPolicy),
        version: toPolicyVersionDto(publishedVersion),
      };
    });
  },

  async markPolicyVersionFailed(policyId, versionId, error) {
    const database = getDb();
    await database
      .update(accessPolicyVersions)
      .set({
        status: "failed",
        validationError: error,
      })
      .where(
        and(
          eq(accessPolicyVersions.policyId, policyId),
          eq(accessPolicyVersions.id, versionId),
        ),
      );
  },

  async rollbackPolicy(organizationId, policyId) {
    const database = getDb();

    return database.transaction(async (tx) => {
      const [policy] = await tx
        .select()
        .from(accessPolicies)
        .where(
          and(
            eq(accessPolicies.organizationId, organizationId),
            eq(accessPolicies.id, policyId),
          ),
        )
        .limit(1);

      if (!policy?.activeVersionId) {
        return null;
      }

      const [candidate] = await tx
        .select()
        .from(accessPolicyVersions)
        .where(
          and(
            eq(accessPolicyVersions.policyId, policyId),
            eq(accessPolicyVersions.status, "archived"),
          ),
        )
        .orderBy(
          desc(accessPolicyVersions.publishedAt),
          desc(accessPolicyVersions.version),
        )
        .limit(1);

      if (!candidate) {
        return null;
      }

      await tx
        .update(accessPolicyVersions)
        .set({
          status: "archived",
        })
        .where(eq(accessPolicyVersions.id, policy.activeVersionId));

      const [publishedVersion] = await tx
        .update(accessPolicyVersions)
        .set({
          status: "published",
          publishedAt: new Date(),
          validationError: null,
        })
        .where(eq(accessPolicyVersions.id, candidate.id))
        .returning();

      const [updatedPolicy] = await tx
        .update(accessPolicies)
        .set({
          activeVersionId: candidate.id,
        })
        .where(eq(accessPolicies.id, policyId))
        .returning();

      if (!publishedVersion || !updatedPolicy) {
        return null;
      }

      return {
        policy: toPolicyDto(updatedPolicy),
        version: toPolicyVersionDto(publishedVersion),
      };
    });
  },

  async listPublishedPolicyVersions() {
    const database = getDb();
    const rows = await database
      .select({
        policy: accessPolicies,
        version: accessPolicyVersions,
      })
      .from(accessPolicies)
      .innerJoin(
        accessPolicyVersions,
        eq(accessPolicies.activeVersionId, accessPolicyVersions.id),
      )
      .where(eq(accessPolicyVersions.status, "published"))
      .orderBy(
        accessPolicies.organizationId,
        accessPolicies.resourceType,
        accessPolicies.action,
      );

    return rows.map((row) => ({
      policy: toPolicyDto(row.policy),
      version: toPolicyVersionDto(row.version),
    }));
  },

  async createBundleArtifact(input) {
    const database = getDb();

    return database.transaction(async (tx) => {
      const [versionRow] = await tx
        .select({
          nextVersion: sql<number>`coalesce(max(${accessPolicyBundles.bundleVersion}), 0) + 1`,
        })
        .from(accessPolicyBundles)
        .where(eq(accessPolicyBundles.organizationId, input.organizationId));

      await tx
        .update(accessPolicyBundles)
        .set({
          active: false,
        })
        .where(eq(accessPolicyBundles.organizationId, input.organizationId));

      const [created] = await tx
        .insert(accessPolicyBundles)
        .values({
          organizationId: input.organizationId,
          bundleVersion: Number(versionRow?.nextVersion ?? 1),
          checksum: input.checksum,
          etag: input.etag,
        })
        .returning();

      if (!created) {
        throw new Error("Policy bundle creation returned no row.");
      }

      return toPolicyBundleRecord(created);
    });
  },

  async getLatestBundleArtifact(organizationId) {
    const database = getDb();
    const whereClause = organizationId
      ? and(
          eq(accessPolicyBundles.organizationId, organizationId),
          eq(accessPolicyBundles.active, true),
        )
      : eq(accessPolicyBundles.active, true);

    const [bundle] = await database
      .select()
      .from(accessPolicyBundles)
      .where(whereClause)
      .orderBy(desc(accessPolicyBundles.createdAt))
      .limit(1);

    return bundle ? toPolicyBundleRecord(bundle) : null;
  },

  async listAccessClients(organizationId) {
    const database = getDb();
    const rows = await database
      .select()
      .from(accessClients)
      .where(eq(accessClients.organizationId, organizationId))
      .orderBy(desc(accessClients.createdAt));

    return {
      items: rows.map(toAccessClientDto),
    };
  },

  async createAccessClient(input) {
    const database = getDb();
    const [created] = await database
      .insert(accessClients)
      .values({
        organizationId: input.organizationId,
        name: input.name,
        tokenHash: input.tokenHash,
        tokenPrefix: input.tokenPrefix,
        createdBy: input.createdBy ?? null,
      })
      .returning();

    if (!created) {
      throw new Error("Access client creation returned no row.");
    }

    return toAccessClientDto(created);
  },

  async findAccessClientByTokenHash(tokenHash) {
    const database = getDb();
    const [client] = await database
      .select()
      .from(accessClients)
      .where(
        and(
          eq(accessClients.tokenHash, tokenHash),
          isNull(accessClients.revokedAt),
        ),
      )
      .limit(1);

    return client ? toAccessClientDto(client) : null;
  },

  async touchAccessClient(clientId) {
    const database = getDb();
    await database
      .update(accessClients)
      .set({
        lastUsedAt: new Date(),
      })
      .where(eq(accessClients.id, clientId));
  },

  async revokeAccessClient(organizationId, clientId) {
    const database = getDb();
    const deleted = await database
      .update(accessClients)
      .set({
        revokedAt: new Date(),
      })
      .where(
        and(
          eq(accessClients.organizationId, organizationId),
          eq(accessClients.id, clientId),
        ),
      )
      .returning({
        id: accessClients.id,
      });

    return deleted.length > 0;
  },

  async appendDecisionLog({
    decision,
    input,
    policyId,
    policyVersionId,
    opaDecisionId,
    evaluationError,
  }) {
    const database = getDb();
    await database.insert(accessDecisionLogs).values({
      organizationId: input.organizationId,
      decisionId: decision.decisionId,
      subject: input.subject,
      resource: input.resource,
      action: input.action,
      context: input.context,
      input,
      allowed: decision.allowed,
      reason: decision.reason,
      policyId: policyId ?? decision.policyId,
      policyVersionId: policyVersionId ?? decision.policyVersionId,
      opaDecisionId: opaDecisionId ?? null,
      opaLatencyMs: Math.round(decision.opaLatencyMs),
      evaluationError: evaluationError ?? null,
    });
  },
});
