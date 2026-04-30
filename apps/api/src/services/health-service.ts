import type { ApiEnv } from "@acme/config";
import type { UsersRepository } from "@acme/db";
import { APP_VERSION, type HealthDto } from "@acme/shared";

import { observeOpaHealth } from "../lib/metrics";
import type { OpaClient } from "../lib/opa-client";

export class HealthService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly env: ApiEnv,
    private readonly opaClient?: OpaClient,
  ) {}

  async getHealth(): Promise<HealthDto> {
    let databaseStatus: HealthDto["checks"]["database"]["status"] = "up";
    let databaseDetail = "Database connection healthy";

    try {
      await this.usersRepository.ping();
    } catch {
      databaseStatus = "degraded";
      databaseDetail = "Database health check failed";
    }

    let opaStatus: HealthDto["checks"]["opa"]["status"] = "up";
    let opaDetail = "OPA policy engine healthy";

    if (this.opaClient) {
      const healthy = await this.opaClient.health();
      observeOpaHealth(healthy ? "healthy" : "unhealthy");

      if (!healthy) {
        opaStatus = "degraded";
        opaDetail =
          "OPA policy engine is unavailable or has not activated bundles";
      }
    }

    return {
      service: this.env.API_SERVICE_NAME,
      environment: this.env.NODE_ENV,
      version: APP_VERSION,
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      timestamp: new Date().toISOString(),
      checks: {
        api: {
          status: "up",
          detail: "API server accepting requests",
        },
        database: {
          status: databaseStatus,
          detail: databaseDetail,
        },
        observability: {
          status: this.env.OTEL_EXPORTER_OTLP_ENDPOINT ? "up" : "degraded",
          detail: this.env.OTEL_EXPORTER_OTLP_ENDPOINT
            ? "OTLP trace exporter configured"
            : "OTLP trace exporter missing",
        },
        opa: {
          status: opaStatus,
          detail: opaDetail,
        },
      },
    };
  }
}
