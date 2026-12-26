import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { ChangedValues } from "@/components/phases/changed-values"
import { CheckMark, SettleMark } from "@/components/phases/decide-mark"
import { Line, LineLink } from "@/components/table-line"
import { checkButtonId, MARKS_ID, PHASE_STATE_ID } from "@/lib/phase-page"
import { markStatusNames, type MarkStatus } from "@/lib/phase-marks"
import { dayOf } from "@/lib/project-calendar"
import {
  keptToolPath,
  markRowId,
  phasePath,
  toolPath,
} from "@/lib/project-paths"
import { phaseTitle, type Phase } from "@/lib/project-routes"
import { toolTitle } from "@/lib/tool-id"

const shown = (time: Date) => shownDay(dayOf(time))

type Screen = { toolId: string; name: string }

type Said = { text: string; by: string; at: Date }

type Mark = {
  id: string
  changedIn: { phase: Phase; version: number; at: Date }
  before: number
  changes: {
    screen: Screen
    field: string
    label: string
    values?: { was: string; now: string }
  }[]
  usedIn: Screen[]
  status: MarkStatus
  answer?: Said
  comment?: Said
  closed?: { by: string; at: Date; version?: number }
}

type InProject = { projectId: string }

function ChangedInCell({
  projectId,
  mark: { id, changedIn },
}: InProject & { mark: Mark }) {
  const { phase, version, at } = changedIn

  return (
    <DataCell label="Changed in">
      {/* A line in the bell opens the page here. */}
      <span id={markRowId(id)} className="flex flex-col gap-1.5">
        <LineLink href={phasePath(projectId, phase.workbook)}>
          {phaseTitle(phase)}, version {version}
        </LineLink>
        <Line quiet className="whitespace-nowrap">
          {shown(at)}
        </Line>
      </span>
    </DataCell>
  )
}

// A table, a drawing or a file has no value to show, so the version from before the
// change is one click away.
function WhatChangedCell({
  projectId,
  mark: { changes, before },
}: InProject & { mark: Mark }) {
  return (
    <DataCell
      label="What changed"
      className="changed-answer -mx-4 px-4 py-2 @xl:mx-0"
    >
      <span className="flex flex-col gap-3">
        {changes.map(({ screen, field, label, values }) => (
          <span
            key={`${screen.toolId} ${field}`}
            className="flex flex-col gap-1"
          >
            <Line className="font-medium">
              {toolTitle(screen)}: {label}
            </Line>
            {values ? (
              <ChangedValues values={values} />
            ) : (
              <LineLink href={keptToolPath(projectId, screen.toolId, before)}>
                Open version {before}
              </LineLink>
            )}
          </span>
        ))}
      </span>
    </DataCell>
  )
}

const SaidLines = ({ said: { text, by, at } }: { said: Said }) => (
  <>
    <Line typed>{text}</Line>
    <Line quiet>
      {shown(at)}, by {by}
    </Line>
  </>
)

function AnswerCell({
  mark: { answer, comment },
}: {
  mark: Pick<Mark, "answer" | "comment">
}) {
  return (
    <DataCell label="Answer">
      {answer && <SaidLines said={answer} />}
      {comment && (
        <>
          <Line className="text-destructive">Asked again</Line>
          <SaidLines said={comment} />
        </>
      )}
      {!answer && !comment && <Line>-</Line>}
    </DataCell>
  )
}

// What the phase used of an earlier one that changed since, until it is settled, the
// oldest first. The last column is there only for whoever has a button in it.
export function MarksBox({
  projectId,
  phase,
  marks,
  may,
}: InProject & {
  phase: Phase
  marks: Mark[]
  may: { answer: boolean; decide: boolean }
}) {
  const toCheck = may.answer
    ? marks.filter(({ status }) => status === "to_check")
    : []

  const toSettle = may.decide
    ? marks.filter(({ status }) => status === "waiting")
    : []

  const hasButtons = toCheck.length + toSettle.length > 0

  return (
    // Takes the focus once the last one is answered.
    <div id={MARKS_ID} tabIndex={-1} className="outline-none">
      <TableBox title="Data that changed">
        <DataTable
          label="Data that changed"
          columns={[
            "Changed in",
            "What changed",
            "Used in",
            "Status",
            "Answer",
            ...(hasButtons ? ["Decision"] : []),
          ]}
          widths={widthsOf([
            "text",
            "long",
            "text",
            "standard",
            "text",
            ...(hasButtons ? (["short"] as const) : []),
          ])}
          keepsLast={hasButtons}
        >
          {marks.map((mark) => (
            <DataRow key={mark.id}>
              <ChangedInCell projectId={projectId} mark={mark} />
              <WhatChangedCell projectId={projectId} mark={mark} />
              <DataCell label="Used in">
                {mark.usedIn.map((screen) => (
                  <LineLink
                    key={screen.toolId}
                    href={toolPath(projectId, screen.toolId)}
                  >
                    {toolTitle(screen)}
                  </LineLink>
                ))}
              </DataCell>
              <DataCell label="Status">
                <Line>{markStatusNames[mark.status]}</Line>
              </DataCell>
              <AnswerCell mark={mark} />
              {hasButtons && (
                <DataCell label="Decision">
                  {toCheck.includes(mark) ? (
                    <CheckMark
                      projectId={projectId}
                      markId={mark.id}
                      title={phaseTitle(phase)}
                      focusAfter={[
                        ...toCheck
                          .filter(({ id }) => id !== mark.id)
                          .map(({ id }) => checkButtonId(id)),
                        MARKS_ID,
                        PHASE_STATE_ID,
                      ]}
                    />
                  ) : toSettle.includes(mark) && mark.answer ? (
                    <SettleMark
                      projectId={projectId}
                      markId={mark.id}
                      answeredAt={mark.answer.at}
                      title={phaseTitle(phase)}
                    />
                  ) : (
                    <Line>-</Line>
                  )}
                </DataCell>
              )}
            </DataRow>
          ))}
        </DataTable>
      </TableBox>
    </div>
  )
}

// Those that are settled, the newest first.
export function SettledMarksBox({
  projectId,
  marks,
}: InProject & { marks: Mark[] }) {
  return (
    <TableBox title="Checked after a change">
      <DataTable
        label="Checked after a change"
        columns={["Changed in", "What changed", "Answer", "Closed"]}
        widths={widthsOf(["text", "long", "long", "text"])}
      >
        {marks.map((mark) => (
          <DataRow key={mark.id}>
            <ChangedInCell projectId={projectId} mark={mark} />
            <WhatChangedCell projectId={projectId} mark={mark} />
            <AnswerCell mark={mark} />
            <DataCell label="Closed">
              {mark.closed && (
                <>
                  <Line>
                    {mark.closed.version === undefined
                      ? "Agreed"
                      : `Approved with version ${mark.closed.version}`}
                  </Line>
                  <Line quiet>
                    {shown(mark.closed.at)}, by {mark.closed.by}
                  </Line>
                </>
              )}
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}
