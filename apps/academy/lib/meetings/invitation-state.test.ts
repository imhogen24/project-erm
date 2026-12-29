import { describe, expect, it } from "vitest"

import { invitationStateOf, lastTryOf } from "./invitation-state"

describe("invitationStateOf", () => {
  it.each([
    ["sent", "sent"],
    ["delivered", "sent"],
    ["queued", "sending"],
    ["failed", "not_sent"],
    ["bounced", "not_sent"],
    ["complained", "not_sent"],
    [undefined, "not_sent"],
  ] as const)("reads %s as %s", (status, state) => {
    expect(invitationStateOf(status)).toBe(state)
  })
})

describe("lastTryOf", () => {
  const key = "meeting-1-0-ama"

  it("starts with the plain key, and sends a failed one again as it is", () => {
    expect(lastTryOf(key, [])).toEqual({ state: "not_sent", nextKey: key })
    expect(lastTryOf(key, [{ key, status: "failed" }])).toEqual({
      state: "not_sent",
      nextKey: key,
    })
  })

  it("gives one that came back a new key, as a key goes out once", () => {
    for (const status of ["bounced", "complained"] as const) {
      expect(lastTryOf(key, [{ key, status }])).toEqual({
        state: "not_sent",
        nextKey: `${key}-2`,
      })
    }
  })

  it("reads the last try, in whichever order the log gives them", () => {
    const tries = [
      { key: `${key}-10`, status: "sent" },
      { key: `${key}-9`, status: "bounced" },
      { key, status: "bounced" },
    ] as const

    expect(lastTryOf(key, tries).state).toBe("sent")
    expect(lastTryOf(key, tries.slice(1)).nextKey).toBe(`${key}-10`)
  })

  it("leaves out the emails of other people and other versions", () => {
    expect(
      lastTryOf(key, [
        { key: "meeting-1-0-kofi", status: "sent" },
        { key: "meeting-1-1-ama", status: "sent" },
      ]).state
    ).toBe("not_sent")
  })
})
