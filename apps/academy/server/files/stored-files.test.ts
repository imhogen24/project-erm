import { randomUUID } from "node:crypto"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { diskStore } from "./disk-store"
import { minutesAfter, signText } from "./signed-text"
import { getStoredFile, putStoredFile } from "./stored-files"

const NOW = new Date("2027-03-01T10:00:00Z")

const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404"

const BYTES = "the bytes"

const file = { type: "image/png", size: BYTES.length }

beforeEach(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-of-the-tests")
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

const at = (url: string) => `http://localhost${url}`

async function addressFor(key = `incoming/${randomUUID()}`) {
  return { key, ...(await diskStore.uploadAddress(key, file, NOW)) }
}

type Address = Awaited<ReturnType<typeof addressFor>>

const put = (
  { url, headers }: Pick<Address, "url" | "headers">,
  {
    body = BYTES,
    now = NOW,
    ...sent
  }: { body?: string; now?: Date; headers?: Record<string, string> } = {}
) =>
  putStoredFile(
    new Request(at(url), {
      method: "PUT",
      headers: {
        ...headers,
        "content-length": String(body.length),
        ...sent.headers,
      },
      body,
    }),
    now
  )

describe("sending a file to the disk", () => {
  it("takes one file once: a second changes nothing", async () => {
    const address = await addressFor()

    expect((await put(address)).status).toBe(200)
    expect((await put(address, { body: "THE BYTES" })).status).toBe(412)
    expect((await diskStore.read(address.key)).toString()).toBe(BYTES)
  })

  it("takes only one of two that arrive together", async () => {
    const address = await addressFor()

    const statuses = await Promise.all(
      [BYTES, "THE BYTES"].map(
        async (body) => (await put(address, { body })).status
      )
    )

    expect(statuses.toSorted()).toEqual([200, 412])
  })

  it("may start for 15 minutes", async () => {
    const [soon, late] = [await addressFor(), await addressFor()]

    expect((await put(soon, { now: minutesAfter(NOW, 14) })).status).toBe(200)
    expect((await put(late, { now: minutesAfter(NOW, 16) })).status).toBe(403)
    expect(await diskStore.sizeOf(late.key)).toBeUndefined()
  })

  it("takes only the exact type and size, and only as one write", async () => {
    const address = await addressFor()

    expect((await put(address, { body: "too many bytes" })).status).toBe(403)

    const wrongs: Record<string, string>[] = [
      { "content-type": "text/html" },
      { "if-none-match": "" },
    ]

    for (const headers of wrongs) {
      expect((await put(address, { headers })).status).toBe(403)
    }

    // More or fewer bytes than the length that was sent.
    for (const body of ["the bytes and more", "few"]) {
      expect(
        (
          await put(address, {
            body,
            headers: { "content-length": String(file.size) },
          })
        ).status
      ).toBe(400)
    }

    expect(await diskStore.sizeOf(address.key)).toBeUndefined()
  })

  // A request whose body comes in parts, or has none, that says it has the right size.
  const putParts = (
    { url, headers }: Address,
    body: ReadableStream<Uint8Array> | null
  ) => {
    const init = {
      method: "PUT",
      headers: { ...headers, "content-length": String(file.size) },
      body,
      duplex: "half",
    }

    return putStoredFile(new Request(at(url), init), NOW)
  }

  it("keeps every part of a file, in order", async () => {
    const address = await addressFor()

    const parts = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of ["the", " by", "tes"]) {
          controller.enqueue(new TextEncoder().encode(part))
        }

        controller.close()
      },
    })

    expect((await putParts(address, parts)).status).toBe(200)
    expect((await diskStore.read(address.key)).toString()).toBe(BYTES)
  })

  it("stops reading at the first part too many", async () => {
    const address = await addressFor()
    const stopped = vi.fn()

    const endless = new ReadableStream<Uint8Array>({
      pull: (controller) => controller.enqueue(new Uint8Array(file.size)),
      cancel: stopped,
    })

    expect((await putParts(address, endless)).status).toBe(400)
    expect(stopped).toHaveBeenCalledOnce()
    expect(await diskStore.sizeOf(address.key)).toBeUndefined()
  })

  it("refuses a request without a body", async () => {
    const address = await addressFor()

    expect((await putParts(address, null)).status).toBe(400)
    expect(await diskStore.sizeOf(address.key)).toBeUndefined()
  })

  it("refuses a changed signature and one made for something else", async () => {
    const { headers, url, key } = await addressFor()
    const { url: other } = await addressFor()
    const link = await diskStore.signedLink(key)

    for (const wrong of [
      `${url.split(".")[0]}.${other.split(".")[1]}`,
      `${url}x`,
      url.split(".")[0]!,
      "/api/stored-files",
      link.replace("open=", "upload="),
    ]) {
      expect((await put({ url: wrong, headers })).status, wrong).toBe(403)
    }
  })
})

describe("opening a file from the disk", () => {
  const open = (url: string, now?: Date) =>
    getStoredFile(new Request(at(url)), now)

  it("sends the file for 5 minutes, with its name and never run as the app", async () => {
    const key = await diskStore.write(
      "Été (1).pdf",
      "application/pdf",
      Buffer.from("%PDF-1")
    )

    vi.useFakeTimers({ now: NOW, toFake: ["Date"] })

    const link = await diskStore.signedLink(key)
    const answer = await open(link, minutesAfter(NOW, 4))

    expect(await answer.text()).toBe("%PDF-1")
    expect(Object.fromEntries(answer.headers)).toEqual({
      "content-type": "application/pdf",
      "content-length": "6",
      "content-disposition": `inline; filename="_t_ (1).pdf"; filename*=UTF-8''%C3%89t%C3%A9%20%281%29.pdf`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
    })
    expect((await open(link, minutesAfter(NOW, 6))).status).toBe(403)
    expect((await open(`${link}x`, NOW)).status).toBe(403)

    await diskStore.remove(key)
    await expect(open(link, NOW)).rejects.toThrow(NOT_FOUND)
  })

  it("refuses a key that is not the app's own, also one that is signed", async () => {
    for (const key of [
      "../etc/passwd",
      "files/../../etc/passwd",
      `files/${randomUUID()}.json`,
      `other/${randomUUID()}`,
    ]) {
      const ends = minutesAfter(NOW, 5)
      const signedOpen = signText("academy-disk-open", { key }, ends)

      const signedUpload = signText(
        "academy-disk-upload",
        { key, ...file },
        ends
      )

      expect(
        (await open(`/api/stored-files?open=${signedOpen}`, NOW)).status
      ).toBe(403)
      expect(
        (
          await put({
            url: `/api/stored-files?upload=${signedUpload}`,
            headers: { "content-type": file.type, "if-none-match": "*" },
          })
        ).status
      ).toBe(403)
      await expect(diskStore.read(key)).rejects.toThrow("Not a key")
      await expect(diskStore.signedLink(key)).rejects.toThrow("Not a key")
    }
  })
})

it("does nothing where the disk is not the storage in use", async () => {
  const address = await addressFor()

  await put(address)

  const link = await diskStore.signedLink(address.key)

  vi.stubEnv("NODE_ENV", "production")
  await expect(getStoredFile(new Request(at(link)))).rejects.toThrow(NOT_FOUND)
  await expect(put(await addressFor())).rejects.toThrow(NOT_FOUND)
})
