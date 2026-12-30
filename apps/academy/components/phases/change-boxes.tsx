import type { ReactNode } from "react"
import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListText,
} from "@/components/look/list"
import { LookDetail, LookDetails } from "@/components/look/details"
import { Line } from "@/components/table-line"
import { CHANGE_REQUEST_ID } from "@/lib/phase-page"
import { putBackName, versionName } from "@/lib/phase-state"
import { dayOf } from "@/lib/project-calendar"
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

const decisionNames = {
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
} as const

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

// "Version 2 approved" over its day, or what else became of the change.
function Result({ result }: Pick<Change, "result">) {
  if (!result) {
    return <span>-</span>
  }

  if (result.kind === "approved") {
    return (
      <span>
        <span className="text-foreground">
          {versionName(result.version)} approved
        </span>{" "}
        {shown(result.at)}
      </span>
    )
  }

  if (result.kind === "put_back") {
    return (
      <>
        <span>
          <span className="text-foreground">{putBackName(result.version)}</span>{" "}
          {shown(result.at)}, by {result.by}
        </span>
        <Line typed className="block text-foreground">
          {result.reason}
        </Line>
      </>
    )
  }

  return (
    <span>
      {result.kind === "open" ? "Open for a change" : "Project closed"}
    </span>
  )
}

// Every request to change the phase, the newest first.
export function ChangesBox({ changes }: { changes: Change[] }) {
  return (
    <LookBlock title="Changes" count={changes.length}>
      <LookList
        label="Changes"
        columns={{
          name: "What should change",
          facts: ["Asked"],
          texts: ["Decision", "Result"],
        }}
        template="minmax(0, 1fr) fit-content(20rem)"
      >
        {changes.map((change) => (
          <LookListRow
            key={change.id}
            name={
              <LookListName label="What should change">
                <Line typed className="look-list-title">
                  {change.reason}
                </Line>
                <span>{screenNames(change)}</span>
                {change.affectedIds && <Line typed>{change.affectedIds}</Line>}
              </LookListName>
            }
            facts={
              <LookListFact label="Asked" says>
                <span>
                  {shown(change.askedAt)}, by {change.askedBy}
                </span>
              </LookListFact>
            }
            texts={
              <>
                <LookListText label="Decision" says>
                  {change.decided ? (
                    <>
                      <span>
                        <span
                          className={
                            change.decided.as === "rejected"
                              ? "text-destructive"
                              : "text-foreground"
                          }
                        >
                          {decisionNames[change.decided.as]}
                        </span>{" "}
                        {shown(change.decided.at)}, by {change.decided.by}
                      </span>
                      {change.decided.reason && (
                        <Line typed className="block text-foreground">
                          {change.decided.reason}
                        </Line>
                      )}
                    </>
                  ) : (
                    <span>Waiting</span>
                  )}
                </LookListText>
                <LookListText label="Result" says>
                  <Result result={change.result} />
                </LookListText>
              </>
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}
