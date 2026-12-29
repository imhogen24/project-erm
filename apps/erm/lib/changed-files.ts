import type { JsonObject } from "@/db/schema"
import type { ClientChanges } from "@/server/intake/client-requests"
import type { FormValues } from "@imhogen/engine/fields/values"

import { clientFilesPayload } from "./client-files"

export type ChangedFile = { name: string; change: "Added" | "Removed" }

// D1.1's files the client added or took off the last time they sent it again,
// by name. An added file is named from D1.1's current list.
export function changedFilesOf(
  changes: ClientChanges | null,
  values: FormValues | JsonObject
): ChangedFile[] {
  if (!changes) {
    return []
  }

  const current = clientFilesPayload.parse(values).attachedFiles

  const removed = clientFilesPayload.parse({
    attachedFiles: changes.removedFiles,
  }).attachedFiles

  return [
    ...current
      .filter((file) => changes.addedFiles.includes(file.fileLink))
      .map((file) => ({ name: file.label, change: "Added" as const })),
    ...removed.map((file) => ({
      name: file.label,
      change: "Removed" as const,
    })),
  ]
}
