import type { NextRequest } from "next/server"

import { getAuth } from "@/server/auth"
import { createProxy } from "@/server/auth/protect"
import { getDatabase } from "@/server/database"

export function proxy(request: NextRequest) {
  return createProxy(getAuth(), getDatabase())(request)
}

// Skip Next.js internals and static files, which end in a file type such as
// .png. Everything else is checked, also a screen such as /tools/02A-P1.1.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.[A-Za-z]\\w*$).*)"],
}
