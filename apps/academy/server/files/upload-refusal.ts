import { can, type Reader } from "@imhogen/engine/permissions"

import { refusals } from "@/lib/screen-refusals"
import { writeRefusal } from "@/server/phases/write-refusal"

import { fileStorage } from "./file-storage"

type Screen = { projectId: string; toolId: string }

// Why a student may not upload now: as for a save, or because there is no storage.
// Undefined for anyone who may never write the screen: `whoUploads` refuses them.
export async function uploadRefusal(
  database: Reader,
  actor: string,
  screen: Screen
): Promise<string | undefined> {
  const refused = await writeRefusal(database, actor, screen)

  if (refused !== undefined || fileStorage()) {
    return refused
  }

  return (await can(database, actor, screen.projectId, screen.toolId, "write"))
    ? refusals.noStorage
    : undefined
}
