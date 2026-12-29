import { isEngineError } from "@imhogen/engine/errors"
import { notFound } from "next/navigation"
import { cache } from "react"

import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import { isSetUp } from "@/server/accounts/is-set-up"
import { isOrWasClient } from "@/server/clients/open-as-client"
import { originOf } from "@/server/linked/read-origin"
import { countReviews } from "@/server/phases/read-reviews"
import { listMyProjects } from "@/server/projects/list-projects"
import { countInvitations } from "@/server/projects/my-invitations"
import { openProject } from "@/server/projects/with-project"

export const myContext = async () => ({
  database: getDatabase(),
  actor: (await requireSession()).user.id,
})

// "Page not found" for whatever the server says is not there for this person.
export async function orNotFound<Found>(read: Promise<Found>): Promise<Found> {
  try {
    return await read
  } catch (error) {
    if (isEngineError(error, "NOT_FOUND")) {
      notFound()
    }

    throw error
  }
}

// How a page under /projects/<project id> goes through the project's gate.
// Every such page calls it itself. Asked once per request.
export const enterProject = cache(async (projectId: string) =>
  orNotFound(openProject({ ctx: await myContext(), input: { projectId } }))
)

// What a project was started from, if it was, for a page that went through the gate.
export const originOfProject = cache((projectId: string) =>
  originOf(getDatabase(), projectId)
)

export type EnteredProject = Awaited<ReturnType<typeof enterProject>>

// Every project the signed-in person is on. Asked once per request.
export const listAllMyProjects = cache(async () =>
  listMyProjects({ ctx: await myContext(), input: {} })
)

// How many invitations wait for the signed-in person, for the menu.
export const countMyInvitations = cache(async () => {
  const { database, actor } = await myContext()

  return countInvitations(database, actor)
})

// Whether the signed-in person supervises a project, and how many phases wait for
// them, for the menu.
export const countMyReviews = cache(async () =>
  countReviews({ ctx: await myContext() })
)

// Whether the signed-in person is or ever was a client of any project.
export const isMyClientPortalShown = cache(async () => {
  const { database, actor } = await myContext()

  return isOrWasClient(database, actor)
})

// Whether the signed-in person has set up a student, lecturer or staff account.
export const isAccountSetUp = cache(async () =>
  isSetUp({ ctx: await myContext() })
)
