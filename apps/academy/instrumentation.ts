import { checkEnv } from "@/env"

// Next.js runs this once as each server starts. On the Node.js server it
// loads Academy's engine setup (lib/tools.ts) before any request reaches the
// engine. Next.js fills in NEXT_RUNTIME as it builds, so the edge build leaves
// this code out.
export async function register() {
  checkEnv()

  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("@/lib/tools")
  }
}
