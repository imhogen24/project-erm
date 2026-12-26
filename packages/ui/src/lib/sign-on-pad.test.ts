import { describe, expect, it, vi } from "vitest"

import { signOnPad } from "./sign-on-pad"

const signed = { name: "Kwame Asante", drawing: "file:1" }

const cell = { field: "operators", row: 2, column: "signature" }

const pad = { fieldKey: "operators", updatedAt: "2026-12-20T11:10:00.000Z" }

const given = { recordId: "r1", submittedAt: null, signed }

const reload = { status: "error", message: "Reload and try again." }

const done = async () => ({ status: "done" as const })

describe("a signature drawn on the pad", () => {
  it("signs a row on a screen that was given only signRow", async () => {
    const signRow = vi.fn(done)

    expect(
      await signOnPad({ ...given, pad: { ...pad, cell }, signRow })
    ).toEqual({ status: "done" })
    expect(signRow).toHaveBeenCalledWith({
      recordId: "r1",
      ...cell,
      submittedAt: null,
      updatedAt: pad.updatedAt,
      onSite: signed,
    })
  })

  it("signs a field with sign, never with signRow", async () => {
    const sign = vi.fn(done)
    const signRow = vi.fn(done)

    await signOnPad({ ...given, pad, sign, signRow })

    expect(sign).toHaveBeenCalledWith({
      recordId: "r1",
      fieldKey: "operators",
      onSite: { ...signed, updatedAt: pad.updatedAt },
    })
    expect(signRow).not.toHaveBeenCalled()
  })

  it("asks to reload without a record, or without what it needs to sign", async () => {
    const sign = vi.fn(done)

    expect(
      await signOnPad({ ...given, recordId: undefined, pad, sign })
    ).toEqual(reload)
    expect(await signOnPad({ ...given, pad })).toEqual(reload)
    expect(await signOnPad({ ...given, pad: { ...pad, cell }, sign })).toEqual(
      reload
    )
    expect(sign).not.toHaveBeenCalled()
  })
})
