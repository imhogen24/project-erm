import { dispositionOf } from "@imhogen/engine/files/file-response"
import { AwsV4Signer } from "aws4fetch"

import { newKeys } from "./storage-keys"
import {
  OPENS_FOR_MINUTES,
  STARTS_WITHIN_MINUTES,
  type FileDetails,
  type UploadStorage,
} from "./upload-storage"

export type R2Settings = {
  endpoint: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
}

type Asked = {
  method: "GET" | "PUT" | "HEAD" | "DELETE"
  headers?: Record<string, string>
  body?: Uint8Array<ArrayBuffer>
}

// The longest a request to R2 may take. A copy of 128 MB is made within R2.
const LONGEST_MS = 60_000

// What a stored file is opened with: shown in the browser, saved under its own name, and
// never kept by anything between.
const openedAs = ({ name, type }: FileDetails) => ({
  "content-type": type,
  "content-disposition": dispositionOf("inline", name),
  "cache-control": "private, no-store",
})

// Cloudflare R2, which speaks the S3 protocol. The bucket is private: a file opens only
// with a link signed here.
export function r2Store(
  { endpoint, bucket, accessKeyId, secretAccessKey }: R2Settings,
  request: typeof fetch = fetch
): UploadStorage {
  const addressOf = (key: string) =>
    `${endpoint.replace(/\/+$/, "")}/${bucket}/${key}`

  const signer = (url: string, asked: Asked, signQuery: boolean) =>
    new AwsV4Signer({
      ...asked,
      url,
      accessKeyId,
      secretAccessKey,
      service: "s3",
      region: "auto",
      signQuery,
      // Left out otherwise: the type and the length.
      allHeaders: true,
    })

  async function signedAddress(key: string, minutes: number, asked: Asked) {
    const url = `${addressOf(key)}?X-Amz-Expires=${minutes * 60}`

    return (await signer(url, asked, true).sign()).url.toString()
  }

  async function ask(key: string, asked: Asked): Promise<Response> {
    const { url, headers } = await signer(addressOf(key), asked, false).sign()

    // Not signed, as Cloudflare may change it on the way. Without it the size of a file
    // that can be compressed is left out of the answer.
    headers.set("accept-encoding", "identity")

    return request(url, {
      method: asked.method,
      headers,
      body: asked.body,
      cache: "no-store",
      signal: AbortSignal.timeout(LONGEST_MS),
    })
  }

  async function askWell(what: string, key: string, asked: Asked) {
    const answer = await ask(key, asked)

    if (!answer.ok) {
      throw new Error(`The file could not be ${what}: ${answer.status}`)
    }

    return answer
  }

  return {
    signedLink: (key) =>
      signedAddress(key, OPENS_FOR_MINUTES, { method: "GET" }),

    async read(key) {
      const answer = await askWell("read", key, { method: "GET" })

      return Buffer.from(await answer.arrayBuffer())
    },

    async write(name, type, bytes) {
      const key = newKeys.file()

      await askWell("stored", key, {
        method: "PUT",
        headers: openedAs({ name, type }),
        body: new Uint8Array(bytes),
      })

      return key
    },

    async remove(key) {
      await askWell("removed", key, { method: "DELETE" })
    },

    async uploadAddress(key, { type, size }) {
      // Only one write: a finished file can never be replaced.
      const headers = { "content-type": type, "if-none-match": "*" }

      return {
        url: await signedAddress(key, STARTS_WITHIN_MINUTES, {
          method: "PUT",
          headers: { ...headers, "content-length": String(size) },
        }),
        // The browser sets the length itself, and lets nobody else do it.
        headers,
      }
    },

    async sizeOf(key) {
      const answer = await ask(key, { method: "HEAD" })

      if (answer.status === 404) {
        return undefined
      }

      const size = answer.headers.get("content-length")

      if (!answer.ok || size === null) {
        throw new Error(`The file's size could not be read: ${answer.status}`)
      }

      return Number(size)
    },

    async keep(from, to, details) {
      const answer = await askWell("copied", to, {
        method: "PUT",
        headers: {
          ...openedAs(details),
          "x-amz-copy-source": `/${bucket}/${from}`,
          "x-amz-metadata-directive": "REPLACE",
        },
      })

      // A copy can fail after the 200 was sent, with the error in the body.
      const body = await answer.text()

      if (!body.includes("<CopyObjectResult") || body.includes("<Error")) {
        throw new Error("The file could not be copied: an error in the answer")
      }
    },
  }
}
