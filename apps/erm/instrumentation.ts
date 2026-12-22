import { checkEnv } from "@/env"

// Next.js runs this once as each server starts.
export function register() {
  checkEnv()
}
