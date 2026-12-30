import type { ReactNode } from "react"
import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import {
  LookCell,
  LookEntry,
  LookGroup,
  LookRows,
} from "@/components/look/rows"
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
      <TableBox title="Change requested">
        <FieldGrid>
          <FieldItem label="What needs to change, and why" wide>
            <Line typed>{change.reason}</Line>
          </FieldItem>
          <FieldItem label="Screens to change">
            <Line>{screenNames(change)}</Line>
          </FieldItem>
          <FieldItem label="IDs it affects">
            <Line typed>{change.affectedIds ?? "-"}</Line>
          </FieldItem>
          <FieldItem label="Asked">
            <Line>
              {shown(change.askedAt)}, by {change.askedBy}
            </Line>
          </FieldItem>
        </FieldGrid>
        {children && (
          <div className="flex flex-wrap gap-2 px-4 pb-4">{children}</div>
        )}
      </TableBox>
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
    <LookGroup title="Changes" count={changes.length}>
      <LookRows
        label="Changes"
        columns={["Asked", "What should change", "Decision", "Result"]}
      >
        {changes.map((change) => (
          <LookEntry key={change.id} className="look-history look-change">
            <LookCell part="state" label="Asked">
              <span>
                {shown(change.askedAt)}, by {change.askedBy}
              </span>
            </LookCell>
            <LookCell part="name" label="What should change">
              <Line typed className="look-entry-name block">
                {change.reason}
              </Line>
              <span className="block">{screenNames(change)}</span>
              {change.affectedIds && (
                <Line typed className="block">
                  {change.affectedIds}
                </Line>
              )}
            </LookCell>
            <LookCell part="text" label="Decision" showsLabel>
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
            </LookCell>
            <LookCell part="text" label="Result" showsLabel>
              <Result result={change.result} />
            </LookCell>
          </LookEntry>
        ))}
      </LookRows>
    </LookGroup>
  )
}
