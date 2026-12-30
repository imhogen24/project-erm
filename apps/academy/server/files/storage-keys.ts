import { randomUUID } from "node:crypto"

import { isUuid } from "@imhogen/engine/fields/is-uuid"

// The names files are stored under: `incoming/<id>` until an upload is finished,
// then `files/<id>`. A rule of the bucket deletes what stays under `incoming/`.
export const newKeys = {
  incoming: () => `incoming/${randomUUID()}`,
  file: () => `files/${randomUUID()}`,
}

// Where a finished upload is kept.
export const finishedKey = (incoming: string) =>
  incoming.replace(/^incoming\//, "files/")

// Whether a key is of the app's own form, so it never leads to another file.
export function isStorageKey(key: string): boolean {
  const [folder, id = "", ...more] = key.split("/")

  return (
    (folder === "incoming" || folder === "files") &&
    isUuid(id) &&
    more.length === 0
  )
}
