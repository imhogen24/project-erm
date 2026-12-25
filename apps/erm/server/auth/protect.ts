import { env } from "@/env"
import type { Auth } from "@imhogen/engine/auth/auth"
import {
  createProxy as createSharedProxy,
  type OpenAddresses,
} from "@imhogen/engine/auth/protect"

// The ERM's addresses that need no sign-in. Everything not named here does,
// but for signing in itself.
const open: OpenAddresses = {
  paths: [
    // A client makes their account here, then waits to confirm their email.
    // Neither has a session yet.
    "/sign-up",
    "/verify-email",
    // UploadThing calls back here with no session; the route checks its
    // signature, and checks the session itself before any upload.
    "/api/uploadthing",
    // Inngest calls here with no session to list and run the scheduled jobs;
    // the route checks its signature.
    "/api/inngest",
  ],
  // Someone with an invite link has no account yet.
  under: ["/invite/"],
}

export type ProxyOptions = {
  // Dev-only pages answer "not found" in production. Defaults to the build.
  production?: boolean
}

export function createProxy(auth: Auth, options: ProxyOptions = {}) {
  return createSharedProxy(auth, {
    open,
    production: options.production ?? env.NODE_ENV === "production",
  })
}
