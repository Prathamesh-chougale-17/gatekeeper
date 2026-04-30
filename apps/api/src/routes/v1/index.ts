import type { ApiEnv } from "@acme/config";
import { API_V1_PREFIX, APP_NAME, APP_VERSION } from "@acme/shared";
import { OpenAPIHono } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";

import type { HealthService } from "../../services/health-service";
import type { UserService } from "../../services/user-service";
import type { AppContext } from "../../middleware/request-context";
import { createDiagnosticRoutes } from "./logs";
import { createHealthRoutes } from "./health";
import { createPolicyRoutes } from "./policies";
import { createUserRoutes } from "./users";
import { createWebhookRoutes } from "./webhooks";
import type { PolicyService } from "../../services/policy-service";
import type { WebhookService } from "../../services/webhook-service";

export const createV1Routes = ({
  env,
  userService,
  healthService,
  policyService,
  webhookService,
}: {
  env: ApiEnv;
  userService: UserService;
  healthService: HealthService;
  policyService: PolicyService;
  webhookService: WebhookService;
}) => {
  const router = new OpenAPIHono<AppContext>();

  router.doc("/openapi.json", {
    openapi: "3.0.0",
    info: {
      title: `${APP_NAME} API`,
      version: APP_VERSION,
    },
    servers: [
      {
        url: API_V1_PREFIX,
      },
    ],
  });
  router.get(
    "/docs",
    Scalar({
      url: `${API_V1_PREFIX}/openapi.json`,
      pageTitle: `${APP_NAME} API`,
    }),
  );

  router.route("/", createHealthRoutes({ healthService }));
  router.route("/", createUserRoutes({ policyService, userService }));
  router.route("/", createWebhookRoutes({ policyService, webhookService }));
  router.route("/", createPolicyRoutes({ env, policyService }));
  router.route("/", createDiagnosticRoutes({ env }));

  return router;
};
