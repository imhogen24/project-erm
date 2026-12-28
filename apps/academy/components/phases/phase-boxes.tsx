import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { ToolState } from "@imhogen/engine/projects/projects"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { StateBadge } from "@imhogen/ui/components/state-badge"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { cn } from "@imhogen/ui/lib/utils"
import { ReleaseChoice } from "@/components/phases/release-choice"
import { SignButton } from "@/components/phases/sign-button"
import { Line, LineLink } from "@/components/table-line"
import { THESIS_PAGE } from "@/lib/gate"
import { SIGN_OFF_ID, signButtonId } from "@/lib/phase-page"
import {
  decisionName,
  putBackName,
  type ReviewDecision,
} from "@/lib/phase-state"
import { dayOf } from "@/lib/project-calendar"
import { keptToolPath, thesisPath, toolPath } from "@/lib/project-paths"
import { roleNames, type Role } from "@/lib/role-names"
import { toolTitle } from "@/lib/tool-id"

const shown = (time: Date) => shownDay(dayOf(time))

// The boxes of a phase's page, in order. Each has the same rows for everyone;
// only the controls differ.

type OfPhase = { projectId: string; workbook: string }

// A screen, or the page Thesis, as a link once its phase has opened.
function ScreenName({
  projectId,
  screen: { toolId, name },
  isOpened,
  version,
}: {
  projectId: string
  screen: { toolId: string; name: string }
  isOpened: boolean
  // The earlier version it is of, on that version's page.
  version?: number
}) {
  const isThesis = toolId === THESIS_PAGE
  const title = isThesis ? name : toolTitle({ toolId, name })

  return isOpened ? (
    <LineLink
      href={
        isThesis
          ? thesisPath(projectId)
          : version === undefined
            ? toolPath(projectId, toolId)
            : keptToolPath(projectId, toolId, version)
      }
    >
      {title}
    </LineLink>
  ) : (
    <Line>{title}</Line>
  )
}

export function missingOf({
  state,
  wrong,
}: {
  state: ToolState
  wrong: number
}) {
  if (state === "notStarted") {
    return "Not started"
  }

  if (wrong === 0) {
    return "Nothing"
  }

  return wrong === 1 ? "1 answer" : `${wrong} answers`
}

export function ScreensBox({
  projectId,
  screens,
  noScreens,
  isOpened,
  replaced,
}: {
  projectId: string
  screens: { toolId: string; name: string; state: ToolState; wrong: number }[]
  // Said while the phase has no screens built.
  noScreens?: string
  isOpened: boolean
  // While the phase is changed: the version the change replaced, and the labels of
  // the fields that differ from it, by the screen's ID.
  replaced?: { version: number; changed: ReadonlyMap<string, string[]> }
}) {
  const changedSince = replaced && `Changed since version ${replaced.version}`

  return (
    <TableBox title="Screens">
      {noScreens ? (
        <EmptyState size="inline" className="p-4" title={noScreens} />
      ) : (
        <DataTable
          label="Screens"
          columns={[
            "Screen",
            "State",
            "What is missing",
            ...(changedSince ? [changedSince] : []),
          ]}
          widths={widthsOf([
            "long",
            "short",
            "standard",
            ...(changedSince ? (["long"] as const) : []),
          ])}
        >
          {screens.map((screen) => (
            <DataRow key={screen.toolId}>
              <DataCell label="Screen">
                <ScreenName
                  projectId={projectId}
                  screen={screen}
                  isOpened={isOpened}
                />
              </DataCell>
              <DataCell label="State">
                <span className="flex">
                  <StateBadge state={screen.state} />
                </span>
              </DataCell>
              <DataCell label="What is missing">
                <Line>{missingOf(screen)}</Line>
              </DataCell>
              {changedSince && (
                <DataCell label={changedSince}>
                  <Line>
                    {replaced.changed.get(screen.toolId)?.join(", ") || "-"}
                  </Line>
                </DataCell>
              )}
            </DataRow>
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}

export function ChecksBox({
  projectId,
  checks,
  isOpened,
  wasChecked = isOpened,
  version,
}: {
  projectId: string
  checks: {
    id: string
    check: string
    found: string
    needed: string
    screen: { toolId: string; name: string }
    alsoScreens?: { toolId: string; name: string }[]
    alsoScreen?: { toolId: string; name: string }
    problem?: string
    note?: string
  }[]
  isOpened: boolean
  // Nothing was checked yet in a phase that is not open, nor in one that was
  // approved without being submitted.
  wasChecked?: boolean
  // The earlier version these are of, on that version's page.
  version?: number
}) {
  return (
    <TableBox title="Checks">
      {checks.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          title="No checks in this phase"
        />
      ) : (
        <DataTable
          label="Checks"
          columns={["ID", "Check", "Found", "Needed", "Screen", "Result"]}
          widths={widthsOf([
            "serial",
            "text",
            // Some say several things, such as "4 of 4 operands, 5 of 5 operators,
            // 7 stages", so they wrap, as wide as Result, which stays in view.
            "long",
            "long",
            "text",
            "long",
          ])}
        >
          {checks.map(
            ({
              id,
              check,
              found,
              needed,
              screen,
              alsoScreen,
              alsoScreens = alsoScreen ? [alsoScreen] : [],
              problem,
              note,
            }) => (
              <DataRow key={id}>
                <DataCell label="ID">
                  <Line className="whitespace-nowrap">{id}</Line>
                </DataCell>
                <DataCell label="Check">
                  <Line>{check}</Line>
                </DataCell>
                <DataCell label="Found">
                  <Line className="tabular-nums">
                    {wasChecked ? found : "-"}
                  </Line>
                </DataCell>
                <DataCell label="Needed">
                  <Line className="tabular-nums">{needed}</Line>
                </DataCell>
                <DataCell label="Screen">
                  <ScreenName
                    projectId={projectId}
                    screen={screen}
                    isOpened={isOpened}
                    version={version}
                  />
                  {alsoScreens.map((each) => (
                    <ScreenName
                      key={each.toolId}
                      projectId={projectId}
                      screen={each}
                      isOpened={isOpened}
                      version={version}
                    />
                  ))}
                </DataCell>
                <DataCell label="Result">
                  {!wasChecked ? (
                    <Line>-</Line>
                  ) : problem ? (
                    <>
                      <Line className="text-destructive">Failed</Line>
                      <Line quiet>{problem}</Line>
                    </>
                  ) : (
                    <>
                      <Line>Passed</Line>
                      {note && <Line quiet>{note}</Line>}
                    </>
                  )}
                </DataCell>
              </DataRow>
            )
          )}
        </DataTable>
      )}
    </TableBox>
  )
}

export function ReleaseBox({
  projectId,
  workbook,
  releases,
  mayTick,
  isIssued,
}: OfPhase & {
  releases: {
    id: string
    deliverable: string
    owner: string
    isChecked: boolean
  }[]
  mayTick: boolean
  // Once the phase is approved.
  isIssued: boolean
}) {
  return (
    <TableBox title="Release list">
      {releases.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          title="No documents in this phase"
        />
      ) : (
        <DataTable
          label="Release list"
          columns={[
            "ID",
            "Deliverable",
            "Owner",
            "Checked by the team",
            "Status",
          ]}
          widths={widthsOf(["serial", "long", "short", "standard", "short"])}
        >
          {releases.map(({ id, deliverable, owner, isChecked }) => (
            <DataRow key={id}>
              <DataCell label="ID">
                <Line className="whitespace-nowrap">{id}</Line>
              </DataCell>
              <DataCell label="Deliverable">
                <Line>{deliverable}</Line>
              </DataCell>
              <DataCell label="Owner">
                <Line className="whitespace-nowrap">{owner}</Line>
              </DataCell>
              <DataCell label="Checked by the team">
                <ReleaseChoice
                  projectId={projectId}
                  workbook={workbook}
                  item={id}
                  deliverable={deliverable}
                  isChecked={isChecked}
                  mayTick={mayTick}
                />
              </DataCell>
              <DataCell label="Status">
                <Line>{isIssued ? "Issued" : "Pending"}</Line>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}

export type SignOff = {
  key: string
  role: string
  names: string[]
  signsFor: string
  decision: "Pending" | "Approved" | "Revision Required"
  isChanged: boolean
  date?: Date
  comment?: string
  problem?: string
  signAs?: Role
}

export function SignOffBox({
  rows,
  signing,
}: {
  rows: SignOff[]
  // Left out where nothing is ever signed: an earlier version.
  signing?: OfPhase & {
    version: string
    // The screens, the checks and the release list are all in order.
    isComplete: boolean
  }
}) {
  // The column is there only for whoever has a row to sign.
  const signs = signing ? rows.filter(({ signAs }) => signAs !== undefined) : []
  const hasButtons = signs.length > 0

  const focusAfter = (key: string) => [
    ...signs
      .filter((row) => row.key !== key)
      .map((row) => signButtonId(row.key)),
    SIGN_OFF_ID,
  ]

  return (
    // Takes the focus once the last row is signed.
    <div id={SIGN_OFF_ID} tabIndex={-1} className="outline-none">
      <TableBox title="Sign-off">
        <DataTable
          label="Sign-off"
          columns={[
            "Role",
            "Name",
            "Signs for",
            "Decision",
            "Date",
            "Comment",
            ...(hasButtons ? ["Sign"] : []),
          ]}
          widths={widthsOf([
            "text",
            "text",
            "text",
            "standard",
            "short",
            "text",
            ...(hasButtons ? (["short"] as const) : []),
          ])}
          keepsLast={hasButtons}
        >
          {rows.map((row) => (
            <DataRow key={row.key}>
              <DataCell label="Role">
                <Line>{row.role}</Line>
              </DataCell>
              <DataCell label="Name">
                {row.names.length === 0 && !row.problem && <Line>-</Line>}
                {row.names.map((name) => (
                  <Line key={name}>{name}</Line>
                ))}
                {row.problem && (
                  <Line className="text-sm text-destructive">
                    {row.problem}
                  </Line>
                )}
              </DataCell>
              <DataCell label="Signs for">
                <Line>{row.signsFor}</Line>
              </DataCell>
              <DataCell label="Decision">
                <Line
                  className={cn(
                    "whitespace-nowrap",
                    row.decision === "Revision Required" && "text-destructive"
                  )}
                >
                  {row.decision}
                </Line>
                {row.isChanged && (
                  <Line className="text-sm whitespace-nowrap text-destructive">
                    Changed since signed
                  </Line>
                )}
              </DataCell>
              <DataCell label="Date">
                <Line className="whitespace-nowrap">
                  {row.date ? shown(row.date) : "-"}
                </Line>
              </DataCell>
              <DataCell label="Comment">
                <Line typed>{row.comment ?? "-"}</Line>
              </DataCell>
              {hasButtons && (
                <DataCell label="Sign">
                  {signing && row.signAs ? (
                    <SignButton
                      projectId={signing.projectId}
                      workbook={signing.workbook}
                      role={row.signAs}
                      version={signing.version}
                      rowKey={row.key}
                      roleName={roleNames[row.signAs]}
                      again={row.isChanged}
                      isOff={!signing.isComplete}
                      focusAfter={focusAfter(row.key)}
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

export function ReviewsBox({
  reviews,
}: {
  reviews: {
    id: string
    submittedAt: Date
    submittedBy: string
    decision: ReviewDecision
    putBackVersion?: number
    isThesisOnly: boolean
    decidedAt: Date
    decidedBy: string
    comment?: string
  }[]
}) {
  return (
    <TableBox title="Earlier reviews">
      <DataTable
        label="Earlier reviews"
        columns={["Submitted", "Decision", "Decided", "Comment"]}
        widths={widthsOf(["standard", "short", "standard", "long"])}
      >
        {reviews.map((review) => (
          <DataRow key={review.id}>
            <DataCell label="Submitted">
              <Line className="whitespace-nowrap">
                {shown(review.submittedAt)}
              </Line>
              <Line quiet>{review.submittedBy}</Line>
            </DataCell>
            <DataCell label="Decision">
              <Line
                className={cn(
                  "whitespace-nowrap",
                  review.decision === "sent_back" && "text-destructive"
                )}
              >
                {review.decision === "put_back"
                  ? putBackName(review.putBackVersion ?? 1)
                  : decisionName(review.decision, review.isThesisOnly)}
              </Line>
            </DataCell>
            <DataCell label="Decided">
              <Line className="whitespace-nowrap">
                {shown(review.decidedAt)}
              </Line>
              <Line quiet>{review.decidedBy}</Line>
            </DataCell>
            <DataCell label="Comment">
              <Line typed>{review.comment ?? "-"}</Line>
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}
