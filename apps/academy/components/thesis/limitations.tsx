import {
  LookCell,
  LookEntry,
  LookGroup,
  LookRows,
} from "@/components/look/rows"
import { LimitationsTable } from "@/components/phases/failed-test-boxes"
import { Line, LineLink } from "@/components/table-line"
import { phasePath } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import type { Limitations } from "@/lib/thesis"

// Under the chapter marked L: what the thesis must name, worked out from the thesis-only
// passes in force. Nobody types here.
export function ThesisLimitations({
  projectId,
  limitations: { tests, results, skipped },
}: {
  projectId: string
  limitations: Limitations
}) {
  const others = [
    ...results,
    ...skipped.map((phase) => ({
      phase,
      result: "Skipped",
      reason: undefined,
    })),
  ]

  return (
    <LookGroup title="Limitations and future work">
      {tests.length > 0 && (
        <LimitationsTable projectId={projectId} limitations={tests} />
      )}
      {others.length > 0 && (
        <LookRows
          label="Results and skipped phases"
          columns={["Phase", "Result", "Why"]}
        >
          {others.map(({ phase, result, reason }) => (
            <LookEntry key={phase.workbook}>
              <LookCell part="name" label="Phase">
                <span className="look-entry-name">
                  <LineLink href={phasePath(projectId, phase.workbook)}>
                    {phaseTitle(phase)}
                  </LineLink>
                </span>
              </LookCell>
              <LookCell part="state" label="Result">
                <span>{result}</span>
              </LookCell>
              <LookCell
                part="text"
                label="Why"
                className={reason ? undefined : "look-said"}
              >
                <Line typed className="text-foreground">
                  {reason ?? "-"}
                </Line>
              </LookCell>
            </LookEntry>
          ))}
        </LookRows>
      )}
    </LookGroup>
  )
}
