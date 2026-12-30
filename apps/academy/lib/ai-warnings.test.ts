import { expect, it, vi } from "vitest"

import type { StoredScreenAiEntry } from "@/lib/ai-check"
import { startingLimits } from "@/lib/project-limits"
import {
  FAKE_TOOL_ID,
  fakeCheck,
  fakeScreenTool,
} from "@/server/ai-check/testing-warnings"

import { reconcileScreenAi } from "./ai-warnings"

// The rules run with every key somebody types, and some take long.
it("looks for warnings only while one is stored", () => {
  const find = vi.fn(() => [])

  const shown = (stored: StoredScreenAiEntry[]) =>
    reconcileScreenAi({
      resolved: {
        rule: { ...fakeCheck.screens[FAKE_TOOL_ID]!, warnings: { find } },
        kinds: {},
      },
      tool: fakeScreenTool,
      values: {},
      around: { records: {}, limits: startingLimits },
      stored,
    })

  const place = { type: "table", field: "units" } as const

  shown([])
  shown([{ id: "1", entryKind: "note", title: "A", place, why: "", quote: "" }])
  expect(find).not.toHaveBeenCalled()

  shown([
    {
      id: "2",
      entryKind: "warning",
      kind: "row_high",
      warningKey: "U-1",
      place,
      sentence: "",
      advice: null,
      held: {},
    },
  ])
  expect(find).toHaveBeenCalledTimes(1)
})
