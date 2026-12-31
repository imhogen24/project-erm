import type { Auth } from "@imhogen/engine/auth/auth"
import {
  createProxy as createSharedProxy,
  type OpenAddresses,
} from "@imhogen/engine/auth/protect"

import type { Database } from "@/db"
import { env } from "@/env"
import { personaFrom } from "@/lib/account-details"
import {
  FORGOT_PASSWORD_PATH,
  pathAs,
  RESET_PASSWORD_PATH,
  WELCOME_PATH,
} from "@/lib/auth-page"
import {
  INVITATIONS_PATH,
  PAYMENT_MESSAGES_PATH,
  PUBLIC_PORTFOLIOS,
  SHARED_API_PREFIX,
  SHARED_PATH,
} from "@/lib/project-paths"
import { DESIGN_PATH } from "@/lib/design-path"
import { PLANS_PATH, QUOTES_PATH, TEXT_PATHS } from "@/lib/website-theme"
import { isSetUp } from "@/server/accounts/is-set-up"
import { maySkipSetUp } from "@/server/clients/may-skip-set-up"

// Academy's addresses that need no sign-in, besides signing in itself. A
// person makes their account, then waits to confirm their email, with no
// session yet, and so does whoever forgot the password and chooses a new one. The public website at /, /plans, its pages of text and its quotes at /feedback, and the demo at /demo and under /demo/, are
// open to everyone, and so is the family of parts at /design, which nothing links to; the page at / sends on whoever has a session. So is what is
// under /p/, the portfolio pages: each page and picture checks itself whether it is
// shared (server/portfolio/public-portfolio.ts).
// Inngest calls its route with no session to list and run the scheduled jobs, and Paystack
// tells its own about a payment; each route checks its caller's signature. Everything not named here needs a session.
const open: OpenAddresses = {
  paths: [
    "/",
    PLANS_PATH,
    ...TEXT_PATHS,
    QUOTES_PATH,
    "/sign-up",
    "/verify-email",
    FORGOT_PASSWORD_PATH,
    RESET_PASSWORD_PATH,
    "/api/inngest",
    PAYMENT_MESSAGES_PATH,
    "/demo",
    DESIGN_PATH,
  ],
  under: ["/demo/", PUBLIC_PORTFOLIOS],
}

// Until a person has set up their account, every page sends them to the form.
// A confirm link and a reset link stay open to them: it may be for another account. So does a portfolio
// page, which is for anyone who has its link, the page of the family of parts, and the
// website's pages of text and its quotes: whoever sets up an account may read the terms first.
// Without a quote, /feedback itself sends them on to the form.
export function createProxy(auth: Auth, database: Database) {
  return createSharedProxy(auth, {
    open,
    goFirst: async ({ user }, { pathname, searchParams }) => {
      // From a link of the public website, such as /sign-up?as=lecturer. Given
      // twice it is no answer, as on the pages.
      const as = searchParams.getAll("as")

      const isFree =
        pathname === WELCOME_PATH ||
        pathname === DESIGN_PATH ||
        TEXT_PATHS.includes(pathname) ||
        pathname === QUOTES_PATH ||
        pathname.startsWith(PUBLIC_PORTFOLIOS) ||
        ((pathname === "/verify-email" || pathname === RESET_PASSWORD_PATH) &&
          searchParams.has("token"))

      if (isFree || (await isSetUp({ ctx: { database, actor: user.id } }))) {
        return undefined
      }

      if (await maySkipSetUp(database, user.id)) {
        if (
          pathname === "/sign-up" ||
          pathname === "/sign-in" ||
          pathname === "/verify-email" ||
          pathname === FORGOT_PASSWORD_PATH ||
          pathname === RESET_PASSWORD_PATH
        ) {
          return "/"
        }

        const isClientPath =
          pathname === "/" ||
          pathname === INVITATIONS_PATH ||
          pathname === SHARED_PATH ||
          pathname.startsWith(`${SHARED_PATH}/`) ||
          pathname.startsWith(SHARED_API_PREFIX)

        if (isClientPath) {
          return undefined
        }
      }

      return pathAs(
        WELCOME_PATH,
        personaFrom(as.length === 1 ? as[0] : undefined)
      )
    },
    production: env.NODE_ENV === "production",
  })
}
