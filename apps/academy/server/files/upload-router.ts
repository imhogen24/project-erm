import { recordRoutes } from "@imhogen/engine/files/record-routes"
import { can, type Reader } from "@imhogen/engine/permissions"

import { env } from "@/env"
import { refusals } from "@/lib/screen-refusals"
import { getAuth } from "@/server/auth"
import { getDatabase } from "@/server/database"
import { writeRefusal } from "@/server/phases/write-refusal"

type Screen = { projectId: string; toolId: string }

// Why a student may not upload now: as for a save, or because no storage is set
// up. Undefined for anyone who may never write the screen: the shared routes
// refuse them.
export async function uploadRefusal(
  database: Reader,
  actor: string,
  screen: Screen
): Promise<string | undefined> {
  const refused = await writeRefusal(database, actor, screen)

  if (refused !== undefined || env.UPLOADTHING_TOKEN) {
    return refused
  }

  return (await can(database, actor, screen.projectId, screen.toolId, "write"))
    ? refusals.noStorage
    : undefined
}

// The files students attach to a screen, and its drawings.
export const uploadRouter = recordRoutes({
  session: (headers) => getAuth().api.getSession({ headers }),
  database: getDatabase,
  refusal: uploadRefusal,
})

export type UploadRouter = typeof uploadRouter
