import { checkEnv } from "@/env"

// Next.js runs this once as each server starts. The ERM's app definition and
// record hooks are loaded here, before any request reaches the engine.
export async function register() {
  checkEnv()

  await import("@/server/app-definition")
  await import("@/server/records/hooks")
}
