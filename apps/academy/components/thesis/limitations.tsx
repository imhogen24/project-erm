import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListName,
  LookListRow,
  LookListState,
  LookListText,
} from "@/components/look/list"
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
    <LookBlock title="Limitations and future work">
      {tests.length > 0 && (
        <LimitationsTable projectId={projectId} limitations={tests} />
      )}
      {others.length > 0 && (
        <LookList
          label="Results and skipped phases"
          columns={{ name: "Phase", state: "Result", texts: ["Why"] }}
          template="minmax(0, 1fr) max-content"
        >
          {others.map(({ phase, result, reason }) => (
            <LookListRow
              key={phase.workbook}
              name={
                <LookListName label="Phase">
                  <span className="look-list-title">
                    <LineLink
                      isLined
                      href={phasePath(projectId, phase.workbook)}
                    >
                      {phaseTitle(phase)}
                    </LineLink>
                  </span>
                </LookListName>
              }
              state={
                <LookListState label="Result">
                  <span>{result}</span>
                </LookListState>
              }
              texts={
                reason && (
                  <LookListText label="Why">
                    <Line typed className="text-foreground">
                      {reason}
                    </Line>
                  </LookListText>
                )
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}
