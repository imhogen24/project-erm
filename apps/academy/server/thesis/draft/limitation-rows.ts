import type { Limitations } from "@/lib/thesis"
import { shownToolId } from "@/lib/tool-id"
import type { ApprovedRow, ReadPart } from "@/server/ai/approved-work/rows"

// What a thesis must name under limitations, each as a row: every failed test with the
// team's texts, every bad result and every skipped phase.

// After every screen of its phase.
const LAST = Number.MAX_SAFE_INTEGER

const cells = (said: Record<string, string | undefined>) =>
  Object.entries(said).flatMap(([label, value]) =>
    value === undefined || value.trim() === "" ? [] : [{ label, value }]
  )

export function limitationRows(
  { tests, results, skipped }: Limitations,
  parts: readonly ReadPart[],
  isPrivate: (text: string) => boolean
): ApprovedRow[] {
  const approved = parts.flatMap(({ rows }) => rows)

  const rows: ApprovedRow[] = [
    ...tests.flatMap(({ phase, tests: failed }) =>
      failed.map((test): ApprovedRow => {
        const { toolId } = test.screen

        // The same test in its table, so both are one source.
        const same = approved.find(
          (row) => row.toolId === toolId && row.id === test.id
        )

        return {
          screen: shownToolId(toolId),
          label: test.id,
          at: same?.at ?? [phase.number, LAST, 0],
          ...(same && { part: same.part }),
          toolId,
          id: test.id,
          cells: cells({
            Limitation:
              test.found === undefined ? "Test not run" : "Failed test",
            Test: test.name,
            Kind: test.kind,
            Needed: test.needed,
            Found: test.found,
            Why: test.why,
            "What should be done next": test.next,
          }),
        }
      })
    ),
    ...results.map(({ phase, result, reason }): ApprovedRow => ({
      screen: `P${phase.number}`,
      label: "result",
      at: [phase.number, LAST, 0],
      cells: cells({
        Phase: phase.name,
        Result: result,
        "Reason for going on to the thesis": reason,
      }),
    })),
    ...skipped.map((phase): ApprovedRow => ({
      screen: `P${phase.number}`,
      label: "skipped",
      at: [phase.number, LAST, 0],
      cells: cells({ "Skipped phase": `P${phase.number} ${phase.name}` }),
    })),
  ]

  return rows.map((row) => ({
    ...row,
    cells: row.cells.filter(({ value }) => !isPrivate(value)),
  }))
}
