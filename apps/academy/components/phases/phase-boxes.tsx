import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { ToolState } from "@imhogen/engine/projects/projects"
import Link from "next/link"

import { LookFace } from "@/components/look/face"
import { LookState, RingSign, StateRing } from "@/components/look/state"
import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
  LookListText,
} from "@/components/look/list"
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
import { wordOf, type StateOf } from "@/lib/states"
import { shownToolId, toolTitle } from "@/lib/tool-id"

const shown = (time: Date) => shownDay(dayOf(time))

// The lists of a phase's page. Each has the same rows for everyone; only the controls
// differ. How a row stands is the ring before it and its word at the end, and what is
// missing or wrong is said in words, in ink, while everything in order steps back.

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
    <LineLink isLined href={addressOf(projectId, toolId, version)}>
      {title}
    </LineLink>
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
    <span className="look-list-title">{words}</span>
  ) : (
    <Link href={href} className="look-list-title stretched-link">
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
    <LookBlock
      id={SCREENS_ID}
      title="Screens"
      count={noScreens ? undefined : screens.length}
    >
      {noScreens ? (
        <LookNothing title={noScreens} />
      ) : (
        <LookList
          label="Screens"
          columns={{
            name: "Screen",
            state: "State",
            facts: ["What is missing"],
            texts: changedSince ? [changedSince] : [],
          }}
          template="minmax(0, 1fr) max-content 7rem"
          className="look-list-signs"
        >
          {screens.map((screen) => {
            const isWhole = screen.state !== "notStarted" && screen.wrong === 0
            const changed = replaced?.changed.get(screen.toolId)?.join(", ")

            return (
              <LookListRow
                key={screen.toolId}
                opens={isOpened}
                isQuiet={!isOpened}
                name={
                  <LookListName
                    label="Screen"
                    lead={<StateRing kind="screen" is={screen.state} />}
                  >
                    <ScreenRowName
                      screen={screen}
                      href={
                        isOpened
                          ? addressOf(projectId, screen.toolId)
                          : undefined
                      }
                    />
                  </LookListName>
                }
                state={
                  <LookListState label="State">
                    {wordOf("screen", screen.state)}
                  </LookListState>
                }
                facts={
                  <LookListFact label="What is missing">
                    {/* Said once: its state has the same words. */}
                    {screen.state !== "notStarted" &&
                      (isOpened && screen.first ? (
                        <Link
                          href={missingAnswerPath(
                            projectId,
                            screen.toolId,
                            screen.first.place
                          )}
                          // Over the link of its row, and clear of the name's words.
                          className="look-text-link z-2 after:-inset-y-1!"
                        >
                          <span>{missingOf(screen)}</span> missing
                        </Link>
                      ) : (
                        // One with nothing missing says so only to a screen reader.
                        <span className={isWhole ? "sr-only" : "look-ink-full"}>
                          <span>{missingOf(screen)}</span> missing
                        </span>
                      ))}
                  </LookListFact>
                }
                texts={
                  changedSince &&
                  changed && (
                    <LookListText label={changedSince} says>
                      <Line>{changed}</Line>
                    </LookListText>
                  )
                }
              />
            )
          })}
        </LookList>
      )}
    </LookBlock>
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

    const is: StateOf<"check"> = !wasChecked
      ? "unchecked"
      : problem === undefined
        ? "passed"
        : isWaiting(each)
          ? "not_yet"
          : "failed"

    return (
      <LookListRow
        key={id}
        id={checkRowId(id)}
        isQuiet={!wasChecked}
        name={
          <LookListName label="Check" lead={<StateRing kind="check" is={is} />}>
            <span className="look-list-title">{check}</span>
          </LookListName>
        }
        state={
          <LookListState label="Result">
            <span>{wordOf("check", is)}</span>
          </LookListState>
        }
        facts={
          <>
            <LookListFact label="ID" className="whitespace-nowrap tabular-nums">
              <span>{id}</span>
            </LookListFact>
            <LookListFact label="Found" says className="tabular-nums">
              <span>{wasChecked ? found : "-"}</span>
            </LookListFact>
            <LookListFact label="Needed" says className="tabular-nums">
              <span>{needed}</span>
            </LookListFact>
            <LookListFact label="Screen">
              {[screen, ...alsoScreens].map((each) => (
                <ScreenName
                  key={each.toolId}
                  projectId={projectId}
                  screen={each}
                  isOpened={isOpened}
                  version={version}
                />
              ))}
            </LookListFact>
          </>
        }
        texts={
          wasChecked &&
          (problem ?? note) && (
            <LookListText label="Why">
              <span className={is === "failed" ? "look-ink-full" : undefined}>
                {problem ?? note}
              </span>
            </LookListText>
          )
        }
      />
    )
  }

  return (
    <LookBlock
      id={CHECKS_ID}
      title="Checks"
      count={checks.length || undefined}
      end={
        failed.length > 0 && (
          <span className="look-block-note">{failed.length} failed</span>
        )
      }
    >
      {checks.length === 0 ? (
        <LookNothing title="No checks in this phase" />
      ) : (
        <LookList
          label="Checks"
          columns={{
            name: "Check",
            state: "Result",
            facts: ["ID", "Found", "Needed", "Screen"],
            texts: ["Why"],
          }}
          template="minmax(0, 1.4fr) max-content minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) 4rem"
          className="look-list-signs"
        >
          {/* What failed comes first, each in the order of the sheet. */}
          {failed.map(row)}
          {checks.filter((each) => !failed.includes(each)).map(row)}
        </LookList>
      )}
    </LookBlock>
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
    <LookBlock
      id={RELEASE_LIST_ID}
      title="Release list"
      count={releases.length || undefined}
    >
      {releases.length === 0 ? (
        <LookNothing title="No documents in this phase" />
      ) : (
        <LookList
          label="Release list"
          columns={{
            name: "Deliverable",
            state: "Checked by the team",
            facts: ["ID", "Owner", "Status"],
          }}
          template="minmax(0, 1fr) 5rem minmax(0, 10rem) 5rem max-content"
          className="look-list-signs look-release"
        >
          {releases.map(({ id, deliverable, owner, isChecked }) => (
            <LookListRow
              key={id}
              name={
                <LookListName
                  label="Deliverable"
                  lead={
                    <StateRing
                      kind="release"
                      is={isIssued ? "issued" : "pending"}
                    />
                  }
                >
                  <span className="look-list-title">{deliverable}</span>
                </LookListName>
              }
              // Beside the name on a phone too, as somebody goes down the list with it.
              state={
                <LookListState label="Checked by the team">
                  <ReleaseChoice
                    projectId={projectId}
                    workbook={workbook}
                    item={id}
                    deliverable={deliverable}
                    isChecked={isChecked}
                    mayTick={mayTick}
                  />
                </LookListState>
              }
              facts={
                <>
                  <LookListFact
                    label="ID"
                    className="whitespace-nowrap tabular-nums"
                  >
                    <span>{id}</span>
                  </LookListFact>
                  <LookListFact label="Owner">
                    <span>{owner}</span>
                  </LookListFact>
                  <LookListFact label="Status">
                    <span>
                      {wordOf("release", isIssued ? "issued" : "pending")}
                    </span>
                  </LookListFact>
                </>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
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

const signatures = {
  Pending: "pending",
  Approved: "approved",
  "Revision Required": "revision",
} as const satisfies Record<SignOff["decision"], StateOf<"signature">>

// One the work outgrew has the ring of what must be done, and says both.
function SignatureState({
  row: { decision, isChanged },
}: {
  row: Pick<SignOff, "decision" | "isChanged">
}) {
  const is = signatures[decision]

  return isChanged ? (
    <LookState kind="signature" is="changed">
      <span className="block">{wordOf("signature", is)}</span>
      <span className="look-ink-full block">
        {wordOf("signature", "changed")}
      </span>
    </LookState>
  ) : (
    <LookState kind="signature" is={is} />
  )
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
    <LookBlock
      id={SIGN_OFF_ID}
      title="Sign-off"
      end={
        // Said once for every Sign, which are all off for the same reason.
        hasButtons &&
        signing &&
        !signing.isComplete && (
          <a
            href={`#${GATE_ID}`}
            className="look-block-note look-text-link whitespace-normal!"
          >
            Sign once the rest is in order
          </a>
        )
      }
    >
      <LookList
        label="Sign-off"
        columns={{
          name: "Name",
          state: "Decision",
          facts: ["Role", "Signs for", "Date"],
          action: hasButtons ? "Sign" : undefined,
          texts: ["Comment"],
        }}
        template={`minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) 6rem 8rem${hasButtons ? " max-content" : ""}`}
      >
        {rows.map((row) => (
          <LookListRow
            key={row.key}
            name={
              <LookListName
                label="Name"
                lead={
                  row.names[0] ? (
                    <LookFace name={row.names[0]} size="large" />
                  ) : (
                    <RingSign ring="nobody" className="look-ring-seat" />
                  )
                }
              >
                {row.names.length === 0 && !row.problem && <span>-</span>}
                {row.names.map((name) => (
                  <span key={name} className="look-list-title">
                    {name}
                  </span>
                ))}
                {row.problem && (
                  <span className="look-ink-full">{row.problem}</span>
                )}
              </LookListName>
            }
            state={
              <LookListState label="Decision">
                {row.names.length === 0 ? (
                  <span>{row.decision}</span>
                ) : (
                  <SignatureState row={row} />
                )}
              </LookListState>
            }
            facts={
              <>
                <LookListFact label="Role">
                  <span>{row.role}</span>
                </LookListFact>
                <LookListFact label="Signs for">
                  {row.signsFor !== "-" && <span>{row.signsFor}</span>}
                </LookListFact>
                <LookListFact label="Date">
                  {row.date && (
                    <span className="whitespace-nowrap">{shown(row.date)}</span>
                  )}
                </LookListFact>
              </>
            }
            texts={
              row.comment && (
                <LookListText label="Comment" className="look-comment">
                  <Line typed>{row.comment}</Line>
                </LookListText>
              )
            }
            action={
              hasButtons && (
                <LookListAction label="Sign">
                  {signing && row.signAs && (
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
    <LookBlock title="Earlier reviews" count={reviews.length}>
      <LookList
        label="Earlier reviews"
        columns={{
          name: "Decision",
          facts: ["Submitted", "Decided"],
          texts: ["Comment"],
        }}
        template="minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)"
        className="look-list-signs"
      >
        {reviews.map((review) => (
          <LookListRow
            key={review.id}
            name={
              <LookListName
                label="Decision"
                lead={<StateRing kind="review" is={review.decision} />}
              >
                <span className="look-list-title">
                  {review.decision === "put_back"
                    ? putBackName(review.putBackVersion ?? 1)
                    : decisionName(review.decision, review.isThesisOnly)}
                </span>
              </LookListName>
            }
            facts={
              <>
                <LookListFact label="Submitted" says>
                  <span>
                    {shown(review.submittedAt)}, by {review.submittedBy}
                  </span>
                </LookListFact>
                <LookListFact label="Decided" says>
                  <span>
                    {shown(review.decidedAt)}, by {review.decidedBy}
                  </span>
                </LookListFact>
              </>
            }
            texts={
              review.comment && (
                <LookListText label="Comment" className="look-comment">
                  <Line typed>{review.comment}</Line>
                </LookListText>
              )
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}
