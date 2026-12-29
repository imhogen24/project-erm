import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { AiError } from "./ai-error"
import { createAnthropic, MODEL } from "./anthropic"

const KEY = "sk-ant-never-shown"

const SECRET = "Ama is ill"

const schema = z.object({ words: z.array(z.string()) })

const message = (change: JsonObject = {}): JsonObject => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: MODEL,
  content: [
    { type: "thinking", thinking: "", signature: "x" },
    { type: "text", text: JSON.stringify({ words: ["drum"] }) },
  ],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 812, output_tokens: 64 },
  ...change,
})

const answers = (body: JsonObject, status = 200) =>
  Promise.resolve(Response.json(body, { status }))

function askThrough(send: typeof fetch, timeLimit?: number) {
  const { ask } = createAnthropic({ key: KEY, fetch: send, timeLimit })

  return ask({ instructions: "Find the words.", text: SECRET, schema })
}

const failure = async (send: typeof fetch, timeLimit?: number) => {
  const error = await askThrough(send, timeLimit).then(
    () => undefined,
    (thrown: Error) => thrown
  )

  if (!(error instanceof AiError)) {
    throw new Error("It did not fail as an AI does")
  }

  // Nothing of what was sent, answered or signed with is in it.
  const told = `${error} ${error.stack} ${JSON.stringify(error)} ${String(error.cause)}`

  expect(told).not.toContain(SECRET)
  expect(told).not.toContain("drum")
  expect(told).not.toContain(KEY)

  return error
}

describe("asking Anthropic", () => {
  it("sends the text apart from the instructions, with the schema and no tools", async () => {
    const send = vi.fn<typeof fetch>(() => answers(message()))

    await expect(askThrough(send)).resolves.toEqual({
      answer: { words: ["drum"] },
      tokens: { tokensIn: 812, tokensOut: 64 },
    })

    const [url, init] = send.mock.calls[0]!
    const body = JSON.parse(String(init!.body))

    expect(String(url)).toBe("https://api.anthropic.com/v1/messages")
    expect(new Headers(init!.headers).get("authorization")).toBe(
      `Bearer ${KEY}`
    )
    expect(body).toMatchObject({
      model: "claude-sonnet-5-6",
      system: "Find the words.",
      messages: [{ role: "user", content: SECRET }],
      output_config: {
        format: {
          type: "json_schema",
          schema: { required: ["words"], additionalProperties: false },
        },
      },
    })
    expect(body).not.toHaveProperty("tools")
  })

  it.each([
    ["refusal", "refused"],
    ["max_tokens", "cut_off"],
    ["schema_enforcement_failed", "unreadable_answer"],
  ])("takes no answer that stopped with %s", async (stop_reason, code) => {
    const error = await failure(() => answers(message({ stop_reason })))

    expect(error.code).toBe(code)
    // It was paid for.
    expect(error.tokens).toEqual({ tokensIn: 812, tokensOut: 64 })
  })

  it.each([
    ["no JSON", "The drum is"],
    ["another shape", JSON.stringify({ approve: "drum" })],
  ])("takes no answer that is %s", async (_name, text) => {
    const content = [{ type: "text", text }]

    expect((await failure(() => answers(message({ content })))).code).toBe(
      "unreadable_answer"
    )
  })

  it("tries once more, and no more", async () => {
    const busy = () =>
      answers(
        { type: "error", error: { type: "api_error", message: SECRET } },
        529
      )

    const once = vi
      .fn<typeof fetch>(() => answers(message()))
      .mockImplementationOnce(busy)

    await expect(askThrough(once)).resolves.toMatchObject({
      answer: { words: ["drum"] },
    })

    const never = vi.fn<typeof fetch>(busy)

    expect((await failure(never)).code).toBe("http_529")
    expect(never).toHaveBeenCalledTimes(2)
  })

  it("gives up after the time limit, the second try included", async () => {
    const never = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError"))
          )
        })
    )

    const started = performance.now()

    expect((await failure(never, 300)).code).toBe("timeout")
    expect(performance.now() - started).toBeLessThan(600)
  })

  it("gives a longer answer the time and the room that are asked for", async () => {
    const never = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError"))
          )
        })
    )

    // The usual limit is far longer than this test.
    const { ask } = createAnthropic({ key: KEY, fetch: never })

    await expect(
      ask({
        instructions: "Find the words.",
        text: SECRET,
        schema,
        timeLimit: 200,
        mostTokens: 20_000,
      })
    ).rejects.toMatchObject({ code: "timeout" })
    expect(JSON.parse(String(never.mock.calls[0]![1]!.body))).toMatchObject({
      max_tokens: 20_000,
    })
  })

  it("says so when there is no connection", async () => {
    const error = await failure(() => Promise.reject(new TypeError(SECRET)))

    expect(error.code).toBe("no_connection")
  })
})
