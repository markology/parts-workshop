import { execSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const maxAttempts = 60;

for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
  try {
    execSync("docker compose exec -T db pg_isready -U parts -d parts_studio", {
      stdio: "ignore",
    });
    console.log("Postgres is ready");
    process.exit(0);
  } catch {
    if (attempt === maxAttempts) {
      console.error("Postgres did not become ready in time");
      process.exit(1);
    }
    await delay(1000);
  }
}
