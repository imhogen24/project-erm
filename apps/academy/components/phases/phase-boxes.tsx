import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { ToolState } from "@imhogen/engine/projects/projects"
import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { stateLabel } from "@imhogen/ui/components/state-badge"
import { cn } from "@imhogen/ui/lib/utils"
import { LookFace } from "@/components/look/face"
import { LookMark } from "@/components/look/mark"
import {
  LookCell,
  LookEntry,
  LookGroup,
  LookLine,
  LookRows,
} from "@/components/look/rows"
import { ReleaseChoice } from "@/components/phases/release-choice"
import { SignButton } from "@/components/phases/sign-button"
import { Line, LineLink } from "@/components/table-line"
import { THESIS_PAGE } from "@/lib/gate"
import {
  CHECKS_ID,
  checkRowId,
  GATE_ID,
  RELEASE_LIST_ID,
  SCREENS_ID,
  SIGN_OFF_ID,
  signButtonId,
} from "@/lib/phase-page"
import type { FirstMissing } from "@/lib/phase-missing"
import {
  decisionName,
  putBackName,
  type ReviewDecision,
} from "@/lib/phase-state"
import { dayOf } from "@/lib/project-calendar"
import {
  keptToolPath,
  missingAnswerPath,
  thesisPath,
  toolPath,
} from "@/lib/project-paths"
import { roleNames, type Role } from "@/lib/role-names"
import { shownToolId, toolTitle } from "@/lib/tool-id"

const shown = (time: Date) => shownDay(dayOf(time))

// The lists of a phase's page. Each has the same rows for everyone; only the controls
// differ. How a row stands is a mark before it and a word at its end, and what is wrong
// is in ink while everything in order steps back.

type OfPhase = { projectId: string; workbook: string }

const addressOf = (projectId: string, toolId: string, version?: number) =>
  toolId === THESIS_PAGE
    ? thesisPath(projectId)
    : version === undefined
      ? toolPath(projectId, toolId)
      : keptToolPath(projectId, toolId, version)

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
  const title = toolId === THESIS_PAGE ? name : toolTitle({ toolId, name })

  return isOpened ? (
    <LineLink href={addressOf(projectId, toolId, version)}>{title}</LineLink>
  ) : (
    <Line>{title}</Line>
  )
}

// The name of a list's row that opens a screen from anywhere on it, its number in grey.
export function ScreenRowName({
  screen: { toolId, name },
  href,
}: {
  screen: { toolId: string; name: string }
  // Left out for a phase that never opened.
  href?: string
}) {
  const words = (
    <>
      {toolId !== THESIS_PAGE && (
        <>
          <span className="look-item-code">{shownToolId(toolId)}</span>{" "}
        </>
      )}
      {name}
    </>
  )

  return href === undefined ? (
    <span className="look-entry-name">{words}</span>
  ) : (
    <Link href={href} className="look-entry-name stretched-link">
      {words}
    </Link>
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
  // `first` for whoever may open the answer that is missing.
  screens: {
    toolId: string
    name: string
    state: ToolState
    wrong: number
    first?: FirstMissing
  }[]
  // Said while the phase has no screens built.
  noScreens?: string
  isOpened: boolean
  // While the phase is changed: the version the change replaced, and the labels of
  // the fields that differ from it, by the screen's ID.
  replaced?: { version: number; changed: ReadonlyMap<string, string[]> }
}) {
  const changedSince = replaced && `Changed since version ${replaced.version}`

  return (
    <LookGroup
      id={SCREENS_ID}
      title="Screens"
      count={noScreens ? undefined : screens.length}
    >
      {noScreens ? (
        <EmptyState size="inline" className="p-4" title={noScreens} />
      ) : (
        <LookRows
          label="Screens"
          columns={[
            "Screen",
            "State",
            "What is missing",
            ...(changedSince ? [changedSince] : []),
          ]}
        >
          {screens.map((screen) => {
            const isWhole = screen.state !== "notStarted" && screen.wrong === 0

            return (
              <LookEntry
                key={screen.toolId}
                mark={<LookMark is={isWhole ? "done" : "open"} />}
                isQuiet={!isOpened}
                className="look-screen"
              >
                <LookCell part="name" label="Screen">
                  <ScreenRowName
                    screen={screen}
                    href={
                      isOpened ? addressOf(projectId, screen.toolId) : undefined
                    }
                  />
                </LookCell>
                <LookCell part="state" label="State">
                  {stateLabel(screen.state)}
                </LookCell>
                <LookCell
                  part="act"
                  label="What is missing"
                  className={cn(
                    "look-screen-missing look-links",
                    // Said once: its state has the same words.
                    screen.state === "notStarted" && "look-said"
                  )}
                >
                  {isOpened && screen.first ? (
                    <Link
                      href={missingAnswerPath(
                        projectId,
                        screen.toolId,
                        screen.first.place
                      )}
                    >
                      <span>{missingOf(screen)}</span> missing
                    </Link>
                  ) : (
                    <span className={isWhole ? undefined : "text-foreground"}>
                      <span>{missingOf(screen)}</span> missing
                    </span>
                  )}
                </LookCell>
                {changedSince && (
                  <LookCell
                    part="text"
                    label={changedSince}
                    showsLabel
                    className={
                      replaced.changed.get(screen.toolId)?.length
                        ? undefined
                        : "look-said"
                    }
                  >
                    <Line>
                      {replaced.changed.get(screen.toolId)?.join(", ") || "-"}
                    </Line>
                  </LookCell>
                )}
              </LookEntry>
            )
          })}
        </LookRows>
      )}
    </LookGroup>
  )
}

type ShownCheck = {
  id: string
  check: string
  found: string
  needed: string
  screen: { toolId: string; name: string }
  alsoScreens?: { toolId: string; name: string }[]
  alsoScreen?: { toolId: string; name: string }
  problem?: string
  note?: string
}

export function ChecksBox({
  projectId,
  checks,
  isOpened,
  wasChecked = isOpened,
  unstarted,
  version,
}: {
  projectId: string
  checks: readonly ShownCheck[]
  isOpened: boolean
  // Nothing was checked yet in a phase that is not open, nor in one that was
  // approved without being submitted.
  wasChecked?: boolean
  // The screens nobody has started. A check that waits for them alone has nothing wrong
  // yet, so it is not red.
  unstarted?: ReadonlySet<string>
  // The earlier version these are of, on that version's page.
  version?: number
}) {
  const failed = wasChecked
    ? checks.filter(({ problem }) => problem !== undefined)
    : []

  const isWaiting = ({
    screen,
    alsoScreen,
    alsoScreens = alsoScreen ? [alsoScreen] : [],
  }: ShownCheck) =>
    [screen, ...alsoScreens].every(({ toolId }) => unstarted?.has(toolId))

  const isAnyRed = failed.some((each) => !isWaiting(each))

  const row = (each: ShownCheck) => {
    const {
      id,
      check,
      found,
      needed,
      screen,
      alsoScreen,
      alsoScreens = alsoScreen ? [alsoScreen] : [],
      problem,
      note,
    } = each

    const isRed = problem !== undefined && !isWaiting(each)

    return (
      <LookEntry
        key={id}
        id={checkRowId(id)}
        mark={
          <LookMark
            is={
              isRed && wasChecked
                ? "failed"
                : problem || !wasChecked
                  ? "open"
                  : "done"
            }
          />
        }
        isQuiet={!wasChecked}
      >
        <LookCell part="code" label="ID">
          {id}
        </LookCell>
        <LookCell part="name" label="Check">
          <span className="look-entry-name">{check}</span>
        </LookCell>
        <LookLine>
          <LookCell label="Found" showsLabel className="tabular-nums">
            <span>{wasChecked ? found : "-"}</span>
          </LookCell>
          <LookCell label="Needed" showsLabel className="tabular-nums">
            <span>{needed}</span>
          </LookCell>
          <LookCell label="Screen" className="look-links">
            {[screen, ...alsoScreens].map((each) => (
              <ScreenName
                key={each.toolId}
                projectId={projectId}
                screen={each}
                isOpened={isOpened}
                version={version}
              />
            ))}
          </LookCell>
        </LookLine>
        <LookCell part="state" label="Result" className="look-result">
          {!wasChecked ? (
            <span>-</span>
          ) : problem ? (
            <>
              <span className={isRed ? "text-destructive" : undefined}>
                Failed
              </span>
              <span
                className={cn("look-result-why", isRed && "text-foreground")}
              >
                {problem}
              </span>
            </>
          ) : (
            <>
              <span>Passed</span>
              {note && <span className="look-result-why">{note}</span>}
            </>
          )}
        </LookCell>
      </LookEntry>
    )
  }

  return (
    <LookGroup
      id={CHECKS_ID}
      title="Checks"
      count={checks.length || undefined}
      note={
        failed.length > 0 && (
          <span className={isAnyRed ? "text-destructive" : undefined}>
            {failed.length} failed
          </span>
        )
      }
    >
      {checks.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          title="No checks in this phase"
        />
      ) : (
        <LookRows
          label="Checks"
          columns={["ID", "Check", "Found", "Needed", "Screen", "Result"]}
          className="look-coded"
        >
          {/* What failed comes first, each in the order of the sheet. */}
          {failed.map(row)}
          {checks.filter((each) => !failed.includes(each)).map(row)}
        </LookRows>
      )}
    </LookGroup>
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
    <LookGroup
      id={RELEASE_LIST_ID}
      title="Release list"
      count={releases.length || undefined}
    >
      {releases.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          title="No documents in this phase"
        />
      ) : (
        <LookRows
          label="Release list"
          columns={[
            "ID",
            "Deliverable",
            "Owner",
            "Checked by the team",
            "Status",
          ]}
        >
          {releases.map(({ id, deliverable, owner, isChecked }) => (
            <LookEntry key={id} className="look-release">
              <LookCell part="code" label="ID">
                {id}
              </LookCell>
              <LookCell part="name" label="Deliverable">
                <span className="look-entry-name">{deliverable}</span>
              </LookCell>
              <LookCell part="act" label="Checked by the team">
                <ReleaseChoice
                  projectId={projectId}
                  workbook={workbook}
                  item={id}
                  deliverable={deliverable}
                  isChecked={isChecked}
                  mayTick={mayTick}
                />
              </LookCell>
              <LookLine>
                <LookCell label="Owner">
                  <span>{owner}</span>
                </LookCell>
                <LookCell label="Status">
                  <span>{isIssued ? "Issued" : "Pending"}</span>
                </LookCell>
              </LookLine>
            </LookEntry>
          ))}
        </LookRows>
      )}
    </LookGroup>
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
    <LookGroup
      id={SIGN_OFF_ID}
      title="Sign-off"
      note={
        // Said once for every Sign, which are all off for the same reason.
        hasButtons &&
        signing &&
        !signing.isComplete && (
          <a href={`#${GATE_ID}`}>Sign once the rest is in order</a>
        )
      }
    >
      <LookRows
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
      >
        {rows.map((row) => (
          <LookEntry
            key={row.key}
            mark={
              row.names[0] ? (
                <LookFace name={row.names[0]} className="size-7" />
              ) : (
                <span className="look-nobody" />
              )
            }
            className="look-signer"
          >
            <LookCell part="text" label="Role" className="look-signer-role">
              <span>{row.role}</span>
            </LookCell>
            <LookCell part="name" label="Name">
              {row.names.length === 0 && !row.problem && <span>-</span>}
              {row.names.map((name) => (
                <span key={name} className="look-entry-name block">
                  {name}
                </span>
              ))}
              {row.problem && (
                <span className="block text-foreground">{row.problem}</span>
              )}
            </LookCell>
            <LookCell
              part="text"
              label="Signs for"
              className={cn(
                "look-signer-for",
                row.signsFor === "-" && "look-said"
              )}
            >
              <span>{row.signsFor}</span>
            </LookCell>
            <LookCell part="state" label="Decision">
              <span
                className={cn(
                  row.decision === "Revision Required" && "text-destructive",
                  row.decision === "Approved" && "text-foreground"
                )}
              >
                {row.decision}
              </span>
              {row.isChanged && (
                <span className="look-signer-changed text-destructive">
                  Changed since signed
                </span>
              )}
            </LookCell>
            <LookCell
              part="state"
              label="Date"
              className={cn("look-signer-date", !row.date && "look-said")}
            >
              <span>{row.date ? shown(row.date) : "-"}</span>
            </LookCell>
            <LookCell
              part="text"
              label="Comment"
              className={row.comment ? "look-comment" : "look-said"}
            >
              <Line typed>{row.comment ?? "-"}</Line>
            </LookCell>
            {hasButtons && (
              <LookCell
                part="act"
                label="Sign"
                className={cn("look-signer-act", !row.signAs && "look-said")}
              >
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
                  <span>-</span>
                )}
              </LookCell>
            )}
          </LookEntry>
        ))}
      </LookRows>
    </LookGroup>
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
    <LookGroup title="Earlier reviews" count={reviews.length}>
      <LookRows
        label="Earlier reviews"
        columns={["Submitted", "Decision", "Decided", "Comment"]}
      >
        {reviews.map((review) => (
          <LookEntry key={review.id} className="look-history">
            <LookCell part="state" label="Submitted" showsLabel>
              <span>
                {shown(review.submittedAt)}, by {review.submittedBy}
              </span>
            </LookCell>
            <LookCell part="name" label="Decision">
              <span
                className={cn(
                  "look-entry-name",
                  review.decision === "sent_back" && "text-destructive"
                )}
              >
                {review.decision === "put_back"
                  ? putBackName(review.putBackVersion ?? 1)
                  : decisionName(review.decision, review.isThesisOnly)}
              </span>
            </LookCell>
            <LookCell part="state" label="Decided">
              <span>
                {shown(review.decidedAt)}, by {review.decidedBy}
              </span>
            </LookCell>
            <LookCell
              part="text"
              label="Comment"
              className={review.comment ? "look-comment" : "look-said"}
            >
              <Line typed>{review.comment ?? "-"}</Line>
            </LookCell>
          </LookEntry>
        ))}
      </LookRows>
    </LookGroup>
  )
}
