import type { Auth } from "@imhogen/engine/auth/auth"
import {
  createProxy as createSharedProxy,
  type OpenAddresses,
} from "@imhogen/engine/auth/protect"

import { env } from "@/env"

// Academy's addresses that need no sign-in, besides signing in itself. A
// person makes their account, then waits to confirm their email, with no
// session yet. Everything not named here needs one.
const open: OpenAddresses = {
  paths: ["/sign-up", "/verify-email"],
  under: [],
}

export function createProxy(auth: Auth) {
  return createSharedProxy(auth, {
    open,
    production: env.NODE_ENV === "production",
  })
}
