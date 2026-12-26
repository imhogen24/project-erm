import type { Auth } from "@imhogen/engine/auth/auth"
import {
  createProxy as createSharedProxy,
  type OpenAddresses,
} from "@imhogen/engine/auth/protect"

import type { Database } from "@/db"
import { env } from "@/env"
import { WELCOME_PATH } from "@/lib/auth-page"
import { isSetUp } from "@/server/accounts/is-set-up"

// Academy's addresses that need no sign-in, besides signing in itself. A
// person makes their account, then waits to confirm their email, with no
// session yet. Everything not named here needs one.
const open: OpenAddresses = {
  paths: ["/sign-up", "/verify-email"],
  under: [],
}

// Until a person has set up their account, every page sends them to the form.
// A confirm link stays open to them: it may be for another account.
export function createProxy(auth: Auth, database: Database) {
  return createSharedProxy(auth, {
    open,
    goFirst: async ({ user }, { pathname, searchParams }) => {
      const isFree =
        pathname === WELCOME_PATH ||
        (pathname === "/verify-email" && searchParams.has("token"))

      return isFree || (await isSetUp({ ctx: { database, actor: user.id } }))
        ? undefined
        : WELCOME_PATH
    },
    production: env.NODE_ENV === "production",
  })
}
