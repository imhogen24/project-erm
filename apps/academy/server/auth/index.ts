import { after } from "next/server"

import { env } from "@/env"
import { getDatabase } from "@/server/database"

import { createAuth, type Auth } from "./auth"

let auth: Auth | undefined

// Built on first use, so a build that never signs anyone in needs no secrets.
export function getAuth() {
  auth ??= createAuth(getDatabase(), {
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    runAfterAnswer: (task) => after(task),
  })

  return auth
}
