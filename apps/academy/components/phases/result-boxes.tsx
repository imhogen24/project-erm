import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Line, LineLink } from "@/components/table-line"
import { reviewDecisionNames } from "@/lib/phase-state"
import { THESIS_ONLY, usedUpNames, type UsedUp } from "@/lib/phase-results"
import { dayOf } from "@/lib/project-calendar"
import { phasePath, toolPath } from "@/lib/project-paths"
import { phaseTitle, type Phase } from "@/lib/project-routes"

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
    <TableBox title="Result">
      <FieldGrid>
        <FieldItem label="Result">
          <Line>{name}</Line>
        </FieldItem>
        <FieldItem label="Found">
          <LineLink href={toolPath(projectId, screen.toolId)}>{found}</LineLink>
        </FieldItem>
        {decided && (
          <FieldItem label="Decision">
            <Line>
              {decided.isThesisOnly
                ? THESIS_ONLY
                : reviewDecisionNames.approved}
            </Line>
          </FieldItem>
        )}
        {decided && decided.usedUp.length > 0 && (
          <FieldItem label="Used up">
            <Line>
              {decided.usedUp.map((each) => usedUpNames[each]).join(", ")}
            </Line>
          </FieldItem>
        )}
        {decided?.why && (
          <FieldItem label="Why" wide>
            <Line typed>{decided.why}</Line>
          </FieldItem>
        )}
        {decided && (
          <FieldItem label="Decided">
            <Line>
              {shownDay(dayOf(decided.at))}, by {decided.by}
            </Line>
          </FieldItem>
        )}
        {linkedRefusal && (
          <FieldItem label="Linked projects">
            <Line>Blocked</Line>
            <Line quiet>{linkedRefusal}</Line>
          </FieldItem>
        )}
      </FieldGrid>
    </TableBox>
  )
}

// Why a phase is left out: the result of an earlier one, and the link to it.
export function SkippedBox({
  projectId,
  by: { phase, result },
}: {
  projectId: string
  by: { phase: Phase; result: string }
}) {
  return (
    <TableBox title="Skipped">
      <FieldGrid>
        <FieldItem label="Result">
          <Line>{result}</Line>
        </FieldItem>
        <FieldItem label="Found in">
          <LineLink href={phasePath(projectId, phase.workbook)}>
            {phaseTitle(phase)}
          </LineLink>
        </FieldItem>
      </FieldGrid>
    </TableBox>
  )
}
