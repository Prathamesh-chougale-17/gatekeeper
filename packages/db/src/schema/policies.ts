import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { organizations, users } from "./auth";

export const accessPolicies = pgTable(
  "access_policies",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    resourceType: text("resource_type").notNull(),
    action: text("action").notNull(),
    activeVersionId: uuid("active_version_id"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("access_policies_org_resource_action_uidx").on(
      table.organizationId,
      table.resourceType,
      table.action,
    ),
    index("access_policies_organization_idx").on(table.organizationId),
  ],
);

export const accessPolicyVersions = pgTable(
  "access_policy_versions",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    policyId: uuid("policy_id")
      .notNull()
      .references(() => accessPolicies.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    status: text("status").default("draft").notNull(),
    packageName: text("package_name").notNull(),
    regoSource: text("rego_source").notNull(),
    tests: jsonb("tests").$type<unknown[]>().default([]).notNull(),
    validationError: text("validation_error"),
    publishedAt: timestamp("published_at"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("access_policy_versions_policy_version_uidx").on(
      table.policyId,
      table.version,
    ),
    index("access_policy_versions_policy_status_idx").on(
      table.policyId,
      table.status,
    ),
  ],
);

export const accessPolicyBundles = pgTable(
  "access_policy_bundles",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    bundleVersion: integer("bundle_version").notNull(),
    checksum: text("checksum").notNull(),
    etag: text("etag").notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("access_policy_bundles_org_version_uidx").on(
      table.organizationId,
      table.bundleVersion,
    ),
    index("access_policy_bundles_org_active_idx").on(
      table.organizationId,
      table.active,
    ),
  ],
);

export const accessClients = pgTable(
  "access_clients",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    tokenPrefix: text("token_prefix").notNull(),
    lastUsedAt: timestamp("last_used_at"),
    revokedAt: timestamp("revoked_at"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("access_clients_token_hash_uidx").on(table.tokenHash),
    index("access_clients_organization_idx").on(table.organizationId),
  ],
);

export const accessDecisionLogs = pgTable(
  "access_decision_logs",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    decisionId: uuid("decision_id").notNull(),
    subject: jsonb("subject").$type<Record<string, unknown>>().notNull(),
    resource: jsonb("resource").$type<Record<string, unknown>>().notNull(),
    action: text("action").notNull(),
    context: jsonb("context").$type<Record<string, unknown>>().notNull(),
    input: jsonb("input").$type<Record<string, unknown>>().notNull(),
    allowed: boolean("allowed").notNull(),
    reason: text("reason").notNull(),
    policyId: uuid("policy_id").references(() => accessPolicies.id, {
      onDelete: "set null",
    }),
    policyVersionId: uuid("policy_version_id").references(
      () => accessPolicyVersions.id,
      {
        onDelete: "set null",
      },
    ),
    opaDecisionId: text("opa_decision_id"),
    opaLatencyMs: integer("opa_latency_ms").notNull(),
    evaluationError: text("evaluation_error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("access_decision_logs_decision_uidx").on(table.decisionId),
    index("access_decision_logs_org_created_idx").on(
      table.organizationId,
      table.createdAt.desc(),
    ),
    index("access_decision_logs_policy_created_idx").on(
      table.policyId,
      table.createdAt.desc(),
    ),
  ],
);
