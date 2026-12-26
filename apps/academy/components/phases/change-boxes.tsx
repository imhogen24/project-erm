import type { ReactNode } from "react"
import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  DataCell,
  DataRow,
  DataTable,
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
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

function Result({ result }: Pick<Change, "result">) {
  if (!result) {
    return <Line>-</Line>
  }

  if (result.kind === "approved") {
    return (
      <>
        <Line className="whitespace-nowrap">
          {versionName(result.version)} approved
        </Line>
        <Line quiet className="whitespace-nowrap">
          {shown(result.at)}
        </Line>
      </>
    )
  }

  if (result.kind === "put_back") {
    return (
      <>
        <Line className="whitespace-nowrap">{putBackName(result.version)}</Line>
        <Line quiet>
          {shown(result.at)}, by {result.by}
        </Line>
        <Line typed>{result.reason}</Line>
      </>
    )
  }

  return (
    <Line className="whitespace-nowrap">
      {result.kind === "open" ? "Open for a change" : "Project closed"}
    </Line>
  )
}

// Every request to change the phase, the newest first.
export function ChangesBox({ changes }: { changes: Change[] }) {
  return (
    <TableBox title="Changes">
      <DataTable
        label="Changes"
        columns={["Asked", "What should change", "Decision", "Result"]}
        widths={widthsOf(["standard", "long", "text", "text"])}
      >
        {changes.map((change) => (
          <DataRow key={change.id}>
            <DataCell label="Asked">
              <Line className="whitespace-nowrap">{shown(change.askedAt)}</Line>
              <Line quiet>by {change.askedBy}</Line>
            </DataCell>
            <DataCell label="What should change">
              <Line typed>{change.reason}</Line>
              <Line quiet>{screenNames(change)}</Line>
              {change.affectedIds && (
                <Line quiet typed>
                  {change.affectedIds}
                </Line>
              )}
            </DataCell>
            <DataCell label="Decision">
              {change.decided ? (
                <>
                  <Line
                    className={
                      change.decided.as === "rejected"
                        ? "text-destructive"
                        : undefined
                    }
                  >
                    {decisionNames[change.decided.as]}
                  </Line>
                  <Line quiet>
                    {shown(change.decided.at)}, by {change.decided.by}
                  </Line>
                  {change.decided.reason && (
                    <Line typed>{change.decided.reason}</Line>
                  )}
                </>
              ) : (
                <Line>Waiting</Line>
              )}
            </DataCell>
            <DataCell label="Result">
              <Result result={change.result} />
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}
