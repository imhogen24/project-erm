import { UTApi } from "uploadthing/server"

import type { FileStorage } from "./storage"

let utapi: UTApi | undefined

// UploadThing's server, for an app that keeps files there (its `storages`).
export const uploadThing: FileStorage = {
  async signedLink(key) {
    // Reads UPLOADTHING_TOKEN on first use.
    utapi ??= new UTApi()

    const { ufsUrl } = await utapi.generateSignedURL(key, { expiresIn: "5m" })

    return ufsUrl
  },
  async read(key) {
    const response = await fetch(await uploadThing.signedLink(key))

    if (!response.ok) {
      throw new Error(`The file could not be read: ${response.status}`)
    }

    return Buffer.from(await response.arrayBuffer())
  },
  async write(name, type, bytes) {
    utapi ??= new UTApi()

    const { data, error } = await utapi.uploadFiles(
      new File([new Uint8Array(bytes)], name, { type })
    )

    if (error) {
      throw new Error(`The file could not be stored: ${error.message}`)
    }

    return data.key
  },
  async remove(key) {
    utapi ??= new UTApi()

    await utapi.deleteFiles(key)
  },
}
