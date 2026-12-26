import { Controller, Get, Logger, ServiceUnavailableException } from "@nestjs/common";

import { SystemDbService } from "../common/system-db.service";

type Readiness = { status: "ok" | "degraded"; checks: Record<string, string> };

// Shorter than the readiness probe's own limit (3 seconds), so that a database
// that accepts connections but never answers is also reported, not just timed out.
const DATABASE_TIMEOUT_MS = 2_000;

// Three-endpoint pattern per docs/16 §10.

@Controller("health")
export class HealthController {
  private readonly log = new Logger("HealthController");

  constructor(private readonly db: SystemDbService) {}

  // Liveness: is the process up?
  @Get("live")
  live(): { status: "ok" } {
    return { status: "ok" };
  }

  // Readiness: are dependencies usable? 503 when not, so that the load balancer
  // stops sending requests here.
  @Get("ready")
  async ready(): Promise<Readiness> {
    const readiness = await this.check();
    if (readiness.status !== "ok") throw new ServiceUnavailableException(readiness);
    return readiness;
  }

  // Startup: have we warmed up?
  @Get("startup")
  startup(): { status: "ok" } {
    return { status: "ok" };
  }

  // Combined endpoint for the SDK. Always 200: the body says what is wrong.
  @Get()
  async overall(): Promise<Readiness> {
    return this.check();
  }

  private async check(): Promise<Readiness> {
    const postgres = await this.checkPostgres();
    return { status: postgres === "ok" ? "ok" : "degraded", checks: { postgres } };
  }

  private async checkPostgres(): Promise<"ok" | "unreachable"> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("no answer in time")), DATABASE_TIMEOUT_MS);
    });
    try {
      await Promise.race([this.db.$queryRaw`SELECT 1`, timeout]);
      return "ok";
    } catch (err) {
      // Logged, not returned: the message names the database host.
      this.log.error(`postgres check failed: ${(err as Error).message}`);
      return "unreachable";
    } finally {
      clearTimeout(timer);
    }
  }
}
