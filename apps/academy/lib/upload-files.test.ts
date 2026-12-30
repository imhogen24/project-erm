import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { uploadFiles } from "./upload-files"

// How the storage answers a PUT, and what it was sent.
let putStatus: number

let sent: { url: string; headers: Record<string, string> }[]

class FakeRequest extends EventTarget {
  upload = new EventTarget()
  status = 0
  #asked: (typeof sent)[number] = { url: "", headers: {} }

  open(_method: string, url: string) {
    this.#asked.url = url
  }

  setRequestHeader(name: string, value: string) {
    this.#asked.headers[name] = value
  }

  send() {
    sent.push(this.#asked)
    this.upload.dispatchEvent(
      Object.assign(new Event("progress"), { loaded: 1, total: 4 })
    )
    this.status = putStatus
    this.dispatchEvent(new Event(putStatus === 0 ? "error" : "load"))
  }
}

const HEADERS = { "content-type": "application/pdf", "if-none-match": "*" }

const file = new File(["x"], "a.pdf")

const started = () =>
  Response.json({ uploads: [{ url: "/to", headers: HEADERS, ticket: "t" }] })

const finished = () => Response.json({ id: "1", name: "a.pdf" })

const answers = (...given: (() => Response)[]) => {
  const request = vi.fn(async () => given.shift()!())

  vi.stubGlobal("fetch", request)

  return request
}

const upload = (onUploadProgress = vi.fn()) =>
  uploadFiles("recordFiles", {
    files: [file],
    input: { projectId: "p", toolId: "t" },
    onUploadProgress,
  })

beforeEach(() => {
  putStatus = 200
  sent = []
  vi.stubGlobal("XMLHttpRequest", FakeRequest)
  vi.useFakeTimers({ toFake: ["setTimeout"] })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it("sends the file where the app says, tells the percent and gives the saved file", async () => {
  const progress = vi.fn()

  answers(started, finished)
  expect(await upload(progress)).toEqual([
    { type: "application/pdf", serverData: { id: "1", name: "a.pdf" } },
  ])
  expect(sent).toEqual([{ url: "/to", headers: HEADERS }])
  expect(progress).toHaveBeenCalledWith({ file, progress: 25 })
})

it("goes on when the file is already there, and stops when it was not taken", async () => {
  putStatus = 412
  answers(started, finished)
  await expect(upload()).resolves.toHaveLength(1)

  for (putStatus of [0, 403, 500]) {
    const request = answers(started, finished)

    await expect(upload()).rejects.toThrow()
    expect(request).toHaveBeenCalledTimes(1)
  }
})

it("asks again to finish after a network error or a mistake of the server", async () => {
  const request = answers(
    started,
    () => {
      throw new TypeError("Failed to fetch")
    },
    () => new Response("", { status: 500 }),
    finished
  )

  const done = upload()

  await vi.runAllTimersAsync()
  await expect(done).resolves.toHaveLength(1)
  expect(request).toHaveBeenCalledTimes(4)
})

it("gives the app's own words when it refuses, at the start or at the end", async () => {
  const refused = () =>
    Response.json({ message: "This phase is not open." }, { status: 403 })

  answers(refused)
  await expect(upload()).rejects.toThrow("This phase is not open.")

  const request = answers(started, refused)

  await expect(upload()).rejects.toThrow("This phase is not open.")
  expect(request).toHaveBeenCalledTimes(2)
})
