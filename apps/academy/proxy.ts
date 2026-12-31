import type { NextRequest } from "next/server"

import { getAuth } from "@/server/auth"
import { createProxy } from "@/server/auth/protect"
import { getDatabase } from "@/server/database"

export function proxy(request: NextRequest) {
  return createProxy(getAuth(), getDatabase())(request)
}

// Skip Next.js internals and static files, which end in a file type such as
// .png. Everything else is checked, also a screen such as /tools/02A-P1.1. Also skip
// /api/stored-files, which takes the files of development and tests: Next.js cuts a body
// over 10 MB that passes here, and the signature in its address guards it.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/stored-files$|.*\\.[A-Za-z]\\w*$).*)",
  ],
}
