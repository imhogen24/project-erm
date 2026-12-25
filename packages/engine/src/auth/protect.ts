import { NextResponse, type NextRequest } from "next/server"

const SIGN_IN_PATH = "/sign-in"

// Better-Auth's own routes must stay open, or nobody could sign in.
const AUTH_ROUTES = "/api/auth/"

// Pages for developers, such as the form preview. Production answers not found.
const DEV_ROUTES = "/dev/"

// The app's addresses that need no sign-in. Signing in itself is always open,
// so no app has to list it.
export type OpenAddresses = {
  // These addresses exactly, and nothing under them.
  paths: readonly string[]
  // Everything under these, such as "/invite/" for each invite link.
  under: readonly `/${string}/`[]
}

export type ProxyOptions = {
  open: OpenAddresses
  // Dev-only pages answer "not found" in production.
  production: boolean
}

// What the proxy asks of the auth: who is signed in, or null.
type SessionReader = {
  api: {
    getSession: (input: { headers: Headers }) => Promise<object | null>
  }
}

// Everything the app does not name as open needs a session.
export function createProxy(
  auth: SessionReader,
  { open, production }: ProxyOptions
) {
  const paths = new Set([SIGN_IN_PATH, ...open.paths])
  const under = [AUTH_ROUTES, ...open.under]

  const isOpen = (pathname: string) =>
    paths.has(pathname) || under.some((start) => pathname.startsWith(start))

  return async function proxy(request: NextRequest) {
    // A page for developers does not exist in production, and says so to
    // everyone, signed in or not.
    if (production && request.nextUrl.pathname.startsWith(DEV_ROUTES)) {
      return NextResponse.rewrite(new URL("/404", request.url))
    }

    if (isOpen(request.nextUrl.pathname)) {
      return NextResponse.next()
    }

    const session = await auth.api.getSession({ headers: request.headers })

    if (session) {
      return NextResponse.next()
    }

    return NextResponse.redirect(new URL(SIGN_IN_PATH, request.url))
  }
}
