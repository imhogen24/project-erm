import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import { Line, LineLink } from "@/components/table-line"
import { reviewDecisionNames } from "@/lib/phase-state"
import { THESIS_ONLY, usedUpNames, type UsedUp } from "@/lib/phase-results"
import { dayOf } from "@/lib/project-calendar"
import { phasePath, toolPath } from "@/lib/project-paths"
import { phaseTitle, type Phase } from "@/lib/project-routes"

// The supervisor's reason, who decided and when, the same in both boxes.
function DecidedItems({ why, at, by }: { why?: string; at: Date; by: string }) {
  return (
    <>
      {why && (
        <LookDetail label="Why" isWide>
          <Line typed>{why}</Line>
        </LookDetail>
      )}
      <LookDetail label="Decided">
        <Line>
          {shownDay(dayOf(at))}, by {by}
        </Line>
      </LookDetail>
    </>
  )
}

// The bad result of a phase, first on its page: what the screens found, and once it
// is approved what the supervisor decided and what follows from it.
export function ResultBox({
  projectId,
  result: { name, found, screen, decided, linkedRefusal },
}: {
  projectId: string
  result: {
    name: string
    found: string
    screen: { toolId: string }
    decided?: {
      isThesisOnly: boolean
      usedUp: UsedUp[]
      why?: string
      at: Date
      by: string
    }
    linkedRefusal?: string
  }
}) {
  return (
    <LookBlock title="Result">
      <LookDetails>
        <LookDetail label="Result">
          <Line>{name}</Line>
        </LookDetail>
        <LookDetail label="Found">
          <LineLink isLined href={toolPath(projectId, screen.toolId)}>
            {found}
          </LineLink>
        </LookDetail>
        {decided && (
          <LookDetail label="Decision">
            <Line>
              {decided.isThesisOnly
                ? THESIS_ONLY
                : reviewDecisionNames.approved}
            </Line>
          </LookDetail>
        )}
        {decided && decided.usedUp.length > 0 && (
          <LookDetail label="Used up">
            <Line>
              {decided.usedUp.map((each) => usedUpNames[each]).join(", ")}
            </Line>
          </LookDetail>
        )}
        {decided && (
          <DecidedItems why={decided.why} at={decided.at} by={decided.by} />
        )}
        {linkedRefusal && (
          <LookDetail label="Linked projects">
            <Line>Blocked</Line>
            <Line quiet>{linkedRefusal}</Line>
          </LookDetail>
        )}
      </LookDetails>
    </LookBlock>
  )
}

// Why a phase is left out: the result of an earlier one, the link to it, and what the
// supervisor decided. For the project only: the public portfolio says "Skipped" alone.
export function SkippedBox({
  projectId,
  by: { phase, result, why, at, by },
}: {
  projectId: string
  by: { phase: Phase; result: string; why?: string; at: Date; by: string }
}) {
  return (
    <LookBlock title="Skipped">
      <LookDetails>
        <LookDetail label="Result">
          <Line>{result}</Line>
        </LookDetail>
        <LookDetail label="Found in">
          <LineLink isLined href={phasePath(projectId, phase.workbook)}>
            {phaseTitle(phase)}
          </LineLink>
        </LookDetail>
        <DecidedItems why={why} at={at} by={by} />
      </LookDetails>
    </LookBlock>
  )
}
