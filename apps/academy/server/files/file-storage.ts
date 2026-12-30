import { env } from "@/env"

import { diskStore } from "./disk-store"
import { r2Store, type R2Settings } from "./r2-store"
import type { UploadStorage } from "./upload-storage"

// dotenvx leaves a value it has no key for as "encrypted:…", as on GitHub's machines and
// for a developer without the keys. That is no setting.
const usable = (value: string | undefined) =>
  value?.startsWith("encrypted:") ? undefined : value

function r2Settings(): R2Settings | undefined {
  const endpoint = usable(env.R2_ENDPOINT)
  const bucket = usable(env.R2_BUCKET)
  const accessKeyId = usable(env.R2_ACCESS_KEY_ID)
  const secretAccessKey = usable(env.R2_SECRET_ACCESS_KEY)

  return endpoint && bucket && accessKeyId && secretAccessKey
    ? { endpoint, bucket, accessKeyId, secretAccessKey }
    : undefined
}

// Where Academy keeps its files now, asked each time. The app under test never uses R2,
// whatever settings are around, so a test run leaves nothing in it. Development uses R2
// when it has all four settings, and a folder on the disk otherwise. A deployed app
// without them has no storage: it runs, and refuses uploads.
export function fileStorage(): UploadStorage | undefined {
  if (env.NODE_ENV === "test") {
    return diskStore
  }

  const settings = r2Settings()

  if (settings) {
    return r2Store(settings)
  }

  return env.NODE_ENV === "production" ? undefined : diskStore
}

// Whether the folder on the disk is the storage in use, so its addresses answer.
export const isOnDisk = () => fileStorage() === diskStore
