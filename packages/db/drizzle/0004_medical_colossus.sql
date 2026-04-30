CREATE TABLE "access_clients" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"token_prefix" text NOT NULL,
	"last_used_at" timestamp,
	"revoked_at" timestamp,
	"created_by" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "access_decision_logs" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"decision_id" uuid NOT NULL,
	"subject" jsonb NOT NULL,
	"resource" jsonb NOT NULL,
	"action" text NOT NULL,
	"context" jsonb NOT NULL,
	"input" jsonb NOT NULL,
	"allowed" boolean NOT NULL,
	"reason" text NOT NULL,
	"policy_id" uuid,
	"policy_version_id" uuid,
	"opa_decision_id" text,
	"opa_latency_ms" integer NOT NULL,
	"evaluation_error" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "access_policies" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"resource_type" text NOT NULL,
	"action" text NOT NULL,
	"active_version_id" uuid,
	"created_by" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "access_policy_bundles" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"bundle_version" integer NOT NULL,
	"checksum" text NOT NULL,
	"etag" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "access_policy_versions" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"policy_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"package_name" text NOT NULL,
	"rego_source" text NOT NULL,
	"tests" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"validation_error" text,
	"published_at" timestamp,
	"created_by" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "access_clients" ADD CONSTRAINT "access_clients_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_clients" ADD CONSTRAINT "access_clients_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_decision_logs" ADD CONSTRAINT "access_decision_logs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_decision_logs" ADD CONSTRAINT "access_decision_logs_policy_id_access_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."access_policies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_decision_logs" ADD CONSTRAINT "access_decision_logs_policy_version_id_access_policy_versions_id_fk" FOREIGN KEY ("policy_version_id") REFERENCES "public"."access_policy_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_policies" ADD CONSTRAINT "access_policies_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_policies" ADD CONSTRAINT "access_policies_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_policy_bundles" ADD CONSTRAINT "access_policy_bundles_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_policy_versions" ADD CONSTRAINT "access_policy_versions_policy_id_access_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."access_policies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_policy_versions" ADD CONSTRAINT "access_policy_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "access_clients_token_hash_uidx" ON "access_clients" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "access_clients_organization_idx" ON "access_clients" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "access_decision_logs_decision_uidx" ON "access_decision_logs" USING btree ("decision_id");--> statement-breakpoint
CREATE INDEX "access_decision_logs_org_created_idx" ON "access_decision_logs" USING btree ("organization_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "access_decision_logs_policy_created_idx" ON "access_decision_logs" USING btree ("policy_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "access_policies_org_resource_action_uidx" ON "access_policies" USING btree ("organization_id","resource_type","action");--> statement-breakpoint
CREATE INDEX "access_policies_organization_idx" ON "access_policies" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "access_policy_bundles_org_version_uidx" ON "access_policy_bundles" USING btree ("organization_id","bundle_version");--> statement-breakpoint
CREATE INDEX "access_policy_bundles_org_active_idx" ON "access_policy_bundles" USING btree ("organization_id","active");--> statement-breakpoint
CREATE UNIQUE INDEX "access_policy_versions_policy_version_uidx" ON "access_policy_versions" USING btree ("policy_id","version");--> statement-breakpoint
CREATE INDEX "access_policy_versions_policy_status_idx" ON "access_policy_versions" USING btree ("policy_id","status");