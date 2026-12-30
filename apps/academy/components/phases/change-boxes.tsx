import type { ReactNode } from "react"
import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
  LookListText,
} from "@/components/look/list"
import { LookDetail, LookDetails } from "@/components/look/details"
import { StateRing } from "@/components/look/state"
import { Line } from "@/components/table-line"
import { CHANGE_REQUEST_ID } from "@/lib/phase-page"
import { putBackName, versionName } from "@/lib/phase-state"
import { dayOf } from "@/lib/project-calendar"
import { wordOf } from "@/lib/states"
import { toolTitle } from "@/lib/tool-id"

const shown = (time: Date) => shownDay(dayOf(time))

type Change = {
  id: string
  askedAt: Date
  askedBy: string
  reason: string
  screens: { toolId: string; name: string }[]
  affectedIds?: string
  decided?: {
    as: "approved" | "rejected" | "withdrawn"
    at: Date
    by: string
    reason?: string
  }
  result?:
    | { kind: "open" }
    | { kind: "approved"; version: number; at: Date }
    | {
        kind: "put_back"
        version: number
        at: Date
        by: string
        reason: string
      }
    | { kind: "project_closed" }
}

const screenNames = ({ screens }: Pick<Change, "screens">) =>
  screens.map((screen) => toolTitle(screen).trim()).join(", ")

// The request that waits, above the other boxes, with the buttons of whoever
// reads it.
export function ChangeRequestedBox({
  change,
  children,
}: {
  change: Change
  // Left out for someone who only reads it.
  children?: ReactNode
}) {
  return (
    // Takes the focus once the request is sent.
    <div id={CHANGE_REQUEST_ID} tabIndex={-1} className="outline-none">
      <LookBlock
        title="Change requested"
        foot={
          children && <div className="flex flex-wrap gap-2">{children}</div>
        }
      >
        <LookDetails>
          <LookDetail label="What needs to change, and why" isWide>
            <Line typed>{change.reason}</Line>
          </LookDetail>
          <LookDetail label="Screens to change">
            <Line>{screenNames(change)}</Line>
          </LookDetail>
          <LookDetail label="IDs it affects">
            <Line typed>{change.affectedIds ?? "-"}</Line>
          </LookDetail>
          <LookDetail label="Asked">
            <Line>
              {shown(change.askedAt)}, by {change.askedBy}
            </Line>
          </LookDetail>
        </LookDetails>
      </LookBlock>
    </div>
  )
}

// "Version 2 approved" with its day, or what else became of the change.
function Result({ result }: { result: NonNullable<Change["result"]> }) {
  if (result.kind === "approved") {
    return (
      <span>
        <span className="look-ink-full">
          {versionName(result.version)} approved
        </span>{" "}
        {shown(result.at)}
      </span>
    )
  }

  if (result.kind === "put_back") {
    return (
      <span>
        <span className="look-ink-full">{putBackName(result.version)}</span>{" "}
        {shown(result.at)}, by {result.by}
      </span>
    )
  }

  // Its ring is on the phase itself. A row has one, and that is the request's.
  return (
    <span>
      {result.kind === "open"
        ? wordOf("phase", "open_for_change")
        : "Project closed"}
    </span>
  )
}

// Every request to change the phase, the newest first, as the reviews over it: how the
// request ended is the ring and the word of the row, who asked and who decided its facts,
// and why on lines of its own.
export function ChangesBox({ changes }: { changes: Change[] }) {
  return (
    <LookBlock title="Changes" count={changes.length}>
      <LookList
        label="Changes"
        columns={{
          name: "What should change",
          state: "Decision",
          facts: ["Asked", "Decided", "Result"],
          texts: ["Why it was decided", "Why it was put back"],
        }}
        template="minmax(0, 1.5fr) repeat(3, minmax(0, 1fr)) max-content"
        className="look-list-signs"
      >
        {changes.map(({ result, decided, ...change }) => {
          const is = decided?.as ?? "waiting"
          const putBack =
            result?.kind === "put_back" ? result.reason : undefined

          return (
            <LookListRow
              key={change.id}
              name={
                <LookListName
                  label="What should change"
                  lead={<StateRing kind="change" is={is} />}
                >
                  <Line typed className="look-list-title">
                    {change.reason}
                  </Line>
                  <span className="flex flex-wrap gap-x-4">
                    <Line>{screenNames(change)}</Line>
                    {change.affectedIds && (
                      <Line typed>{change.affectedIds}</Line>
                    )}
                  </span>
                </LookListName>
              }
              state={
                <LookListState label="Decision">
                  {wordOf("change", is)}
                </LookListState>
              }
              facts={
                <>
                  <LookListFact label="Asked" says>
                    <span>
                      {shown(change.askedAt)}, by {change.askedBy}
                    </span>
                  </LookListFact>
                  <LookListFact label="Decided" says>
                    {decided && (
                      <span>
                        {shown(decided.at)}, by {decided.by}
                      </span>
                    )}
                  </LookListFact>
                  <LookListFact label="Result" says>
                    {result && <Result result={result} />}
                  </LookListFact>
                </>
              }
              texts={
                (decided?.reason || putBack) && (
                  <>
                    <LookListText
                      label="Why it was decided"
                      className="look-comment"
                    >
                      {decided?.reason && <Line typed>{decided.reason}</Line>}
                    </LookListText>
                    <LookListText
                      label="Why it was put back"
                      className="look-comment"
                    >
                      {putBack && <Line typed>{putBack}</Line>}
                    </LookListText>
                  </>
                )
              }
            />
          )
        })}
      </LookList>
    </LookBlock>
  )
}
