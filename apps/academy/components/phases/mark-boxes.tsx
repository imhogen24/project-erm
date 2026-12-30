import { shownDay } from "@imhogen/engine/fields/shown-day"

import { cn } from "@imhogen/ui/lib/utils"
import {
  LookCell,
  LookEntry,
  LookGroup,
  LookRows,
} from "@/components/look/rows"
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
    <LookCell part="name" label="Changed in">
      {/* A line in the bell opens the page here. */}
      <span id={markRowId(id)} className="flex flex-wrap gap-x-3">
        <span className="look-entry-name">
          <LineLink href={phasePath(projectId, phase.workbook)}>
            {phaseTitle(phase)}, version {version}
          </LineLink>
        </span>
        <span>{shown(at)}</span>
      </span>
    </LookCell>
  )
}

// A table, a drawing or a file has no value to show, so the version from before the
// change is one click away.
function WhatChangedCell({
  projectId,
  mark: { changes, before },
}: InProject & { mark: Mark }) {
  return (
    <LookCell part="text" label="What changed" className="look-changed">
      {changes.map(({ screen, field, label, values }) => (
        <span key={`${screen.toolId} ${field}`} className="flex flex-col">
          <span>
            {toolTitle(screen)}: {label}
          </span>
          {values ? (
            <span className="flex flex-col text-foreground">
              <ChangedValues values={values} />
            </span>
          ) : (
            <span className="look-links">
              <LineLink href={keptToolPath(projectId, screen.toolId, before)}>
                Open version {before}
              </LineLink>
            </span>
          )}
        </span>
      ))}
    </LookCell>
  )
}

const SaidLines = ({ said: { text, by, at } }: { said: Said }) => (
  <span className="block">
    <Line typed className="text-foreground">
      {text}
    </Line>{" "}
    <span className="whitespace-nowrap">
      {shown(at)}, by {by}
    </span>
  </span>
)

function AnswerCell({
  mark: { answer, comment },
}: {
  mark: Pick<Mark, "answer" | "comment">
}) {
  const isSaid = answer !== undefined || comment !== undefined

  return (
    <LookCell
      part="text"
      label="Answer"
      showsLabel={isSaid}
      className={isSaid ? undefined : "look-said"}
    >
      {answer && <SaidLines said={answer} />}
      {comment && (
        <>
          <span className="block text-destructive">Asked again</span>
          <SaidLines said={comment} />
        </>
      )}
      {!isSaid && <span>-</span>}
    </LookCell>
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
    <LookGroup id={MARKS_ID} title="Data that changed" count={marks.length}>
      <LookRows
        label="Data that changed"
        columns={[
          "Changed in",
          "What changed",
          "Used in",
          "Status",
          "Answer",
          ...(hasButtons ? ["Decision"] : []),
        ]}
      >
        {marks.map((mark) => {
          const isMine = toCheck.includes(mark) || toSettle.includes(mark)

          return (
            <LookEntry key={mark.id} className="look-point">
              <ChangedInCell projectId={projectId} mark={mark} />
              <WhatChangedCell projectId={projectId} mark={mark} />
              <LookCell
                part="text"
                label="Used in"
                showsLabel
                className="look-links"
              >
                {mark.usedIn.map((screen) => (
                  <LineLink
                    key={screen.toolId}
                    href={toolPath(projectId, screen.toolId)}
                  >
                    {toolTitle(screen)}
                  </LineLink>
                ))}
              </LookCell>
              <LookCell part="state" label="Status">
                <span>{markStatusNames[mark.status]}</span>
              </LookCell>
              <AnswerCell mark={mark} />
              {hasButtons && (
                <LookCell
                  part="act"
                  label="Decision"
                  className={cn("look-entry-act", !isMine && "look-said")}
                >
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
                    <span>-</span>
                  )}
                </LookCell>
              )}
            </LookEntry>
          )
        })}
      </LookRows>
    </LookGroup>
  )
}

// Those that are settled, the newest first.
export function SettledMarksBox({
  projectId,
  marks,
}: InProject & { marks: Mark[] }) {
  return (
    <LookGroup title="Checked after a change" count={marks.length}>
      <LookRows
        label="Checked after a change"
        columns={["Changed in", "What changed", "Answer", "Closed"]}
      >
        {marks.map((mark) => (
          <LookEntry key={mark.id}>
            <ChangedInCell projectId={projectId} mark={mark} />
            <WhatChangedCell projectId={projectId} mark={mark} />
            <AnswerCell mark={mark} />
            <LookCell part="text" label="Closed">
              {mark.closed && (
                <>
                  <span className="text-foreground">
                    {mark.closed.version === undefined
                      ? "Agreed"
                      : `Approved with version ${mark.closed.version}`}
                  </span>
                  <span className="block">
                    {shown(mark.closed.at)}, by {mark.closed.by}
                  </span>
                </>
              )}
            </LookCell>
          </LookEntry>
        ))}
      </LookRows>
    </LookGroup>
  )
}
