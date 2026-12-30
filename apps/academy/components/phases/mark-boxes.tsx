import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
  LookListText,
} from "@/components/look/list"
import { LookState } from "@/components/look/state"
import { ChangedValues } from "@/components/phases/changed-values"
import { CheckMark, SettleMark } from "@/components/phases/decide-mark"
import { Line, LineLink } from "@/components/table-line"
import { checkButtonId, MARKS_ID, PHASE_STATE_ID } from "@/lib/phase-page"
import type { MarkStatus } from "@/lib/phase-marks"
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
    <LookListName label="Changed in">
      {/* A line in the bell opens the page here. */}
      <span
        id={markRowId(id)}
        className="flex flex-wrap items-baseline gap-x-3"
      >
        <span className="look-list-title">
          <LineLink isLined href={phasePath(projectId, phase.workbook)}>
            {phaseTitle(phase)}, version {version}
          </LineLink>
        </span>
        <span>{shown(at)}</span>
      </span>
    </LookListName>
  )
}

// A table, a drawing or a file has no value to show, so the version from before the
// change is one click away.
function WhatChangedCell({
  projectId,
  mark: { changes, before },
}: InProject & { mark: Mark }) {
  return (
    <LookListText label="What changed" className="look-changed">
      {changes.map(({ screen, field, label, values }) => (
        <span key={`${screen.toolId} ${field}`} className="flex flex-col">
          <span>
            {toolTitle(screen)}: {label}
          </span>
          {values ? (
            <span className="look-ink-full flex flex-col">
              <ChangedValues values={values} />
            </span>
          ) : (
            <LineLink
              isLined
              href={keptToolPath(projectId, screen.toolId, before)}
            >
              Open version {before}
            </LineLink>
          )}
        </span>
      ))}
    </LookListText>
  )
}

const SaidLines = ({ said: { text, by, at } }: { said: Said }) => (
  <span className="block">
    <Line typed className="look-ink-full">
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
  return (
    <LookListText label="Answer" says>
      {answer && <SaidLines said={answer} />}
      {comment && (
        <>
          <span className="look-ink-full block">Asked again</span>
          <SaidLines said={comment} />
        </>
      )}
    </LookListText>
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
    <LookBlock id={MARKS_ID} title="Data that changed" count={marks.length}>
      <LookList
        label="Data that changed"
        columns={{
          name: "Changed in",
          state: "Status",
          facts: ["Used in"],
          action: hasButtons ? "Decision" : undefined,
          texts: ["What changed", "Answer"],
        }}
        template={`minmax(0, 1fr) minmax(0, 1fr) max-content${hasButtons ? " max-content" : ""}`}
      >
        {marks.map((mark) => (
          <LookListRow
            key={mark.id}
            name={<ChangedInCell projectId={projectId} mark={mark} />}
            state={
              <LookListState label="Status">
                <LookState kind="mark" is={mark.status} />
              </LookListState>
            }
            facts={
              <LookListFact label="Used in" says>
                {mark.usedIn.map((screen) => (
                  <LineLink
                    key={screen.toolId}
                    isLined
                    href={toolPath(projectId, screen.toolId)}
                  >
                    {toolTitle(screen)}
                  </LineLink>
                ))}
              </LookListFact>
            }
            texts={
              <>
                <WhatChangedCell projectId={projectId} mark={mark} />
                <AnswerCell mark={mark} />
              </>
            }
            action={
              hasButtons && (
                <LookListAction label="Decision">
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
                  ) : (
                    toSettle.includes(mark) &&
                    mark.answer && (
                      <SettleMark
                        projectId={projectId}
                        markId={mark.id}
                        answeredAt={mark.answer.at}
                        title={phaseTitle(phase)}
                      />
                    )
                  )}
                </LookListAction>
              )
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}

// Those that are settled, the newest first.
export function SettledMarksBox({
  projectId,
  marks,
}: InProject & { marks: Mark[] }) {
  return (
    <LookBlock title="Checked after a change" count={marks.length}>
      <LookList
        label="Checked after a change"
        columns={{
          name: "Changed in",
          facts: ["Closed"],
          texts: ["What changed", "Answer"],
        }}
        template="minmax(0, 1fr) minmax(0, 1fr)"
      >
        {marks.map((mark) => (
          <LookListRow
            key={mark.id}
            name={<ChangedInCell projectId={projectId} mark={mark} />}
            facts={
              <LookListFact label="Closed">
                {mark.closed && (
                  <>
                    <span className="look-ink-full">
                      {mark.closed.version === undefined
                        ? "Agreed"
                        : `Approved with version ${mark.closed.version}`}
                    </span>
                    <span>
                      {shown(mark.closed.at)}, by {mark.closed.by}
                    </span>
                  </>
                )}
              </LookListFact>
            }
            texts={
              <>
                <WhatChangedCell projectId={projectId} mark={mark} />
                <AnswerCell mark={mark} />
              </>
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}
