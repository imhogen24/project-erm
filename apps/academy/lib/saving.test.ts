import type { SavingState } from "@imhogen/ui/lib/use-autosave"
import { describe, expect, it } from "vitest"

import { savedAt, savingWords } from "@/lib/saving"

const today = new Date(2026, 11, 22, 16, 5)

const at = new Date(2026, 11, 22, 14, 32).toISOString()

const says = (state: Partial<SavingState>) =>
  savingWords(
    { saving: "idle", unsaved: false, stale: false, updatedAt: at, ...state },
    today
  )

describe("what the bar says about saving", () => {
  it("has the time of the last save on the day itself, and the day later on", () => {
    expect(says({})?.words).toBe("Saved 14:32")
    expect(savedAt(new Date(2026, 11, 3).toISOString(), today)).toBe("3 Dec")
    expect(savedAt(new Date(2025, 11, 3).toISOString(), today)).toBe(
      "3 Dec 2025"
    )
  })

  it("never says saved while something typed is not", () => {
    expect(says({ unsaved: true })?.words).toBe("Saving…")
    expect(says({ saving: "saving", unsaved: true })?.words).toBe("Saving…")
    expect(says({ saving: "retrying", unsaved: true })).toEqual({
      words: "Not saved. Retrying…",
      isWrong: true,
    })
  })

  it("says why a save was refused, once", () => {
    expect(
      says({ message: "Not saved. This phase is not open.", unsaved: true })
    ).toEqual({
      words: "Not saved",
      reason: "This phase is not open.",
      isWrong: true,
    })
    // The box over the record says that somebody else saved it.
    expect(
      says({
        message: "Not saved. Someone else saved this record.",
        stale: true,
        unsaved: true,
      })?.reason
    ).toBeUndefined()
  })

  it("says nothing before there is anything to keep", () => {
    expect(says({ updatedAt: undefined })).toBeUndefined()
  })
})
