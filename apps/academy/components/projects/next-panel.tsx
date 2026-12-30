import type { ReactNode } from "react"

import { shownDay } from "@imhogen/engine/fields/shown-day"
import { cn } from "@imhogen/ui/lib/utils"
import { LookDial, type DialPart } from "@/components/look/dial"
import { LookDialPanel } from "@/components/look/dial-panel"
import { LookNextRow } from "@/components/look/next-row"
import { LookState } from "@/components/look/state"
import { isPassed, type InboxRow } from "@/lib/inbox"
import {
  canAct,
  openNames,
  type ProjectStep,
  type StepReader,
} from "@/lib/next-step"
import { INBOX_PATH } from "@/lib/project-paths"
import { wordOf } from "@/lib/states"

// As many as fit beside the dial. The Inbox has them all.
const MOST = 3

// The dial of a project beside what is said about it.
export function DialPanel({
  title,
  parts,
  count,
  counted,
  children,
}: {
  title: string
  parts: readonly DialPart[]
  // "2 of 7", and what is counted.
  count: string
  counted: string
  children: ReactNode
}) {
  return (
    <LookDialPanel
      label={title}
      headline={title}
      dial={
        <LookDial parts={parts} size="large">
          <strong>{count}</strong>
          <span>{counted}</span>
        </LookDial>
      }
    >
      {children}
    </LookDialPanel>
  )
}

// Whom a step waits for, after the state of its phase.
export const StepWords = ({
  step: { state, says },
}: {
  step: Pick<ProjectStep, "state" | "says">
}) =>
  state ? (
    <LookState kind="phase" is={state}>
      {[wordOf("phase", state), says].filter(Boolean).join(". ")}
    </LookState>
  ) : (
    <span>{says}</span>
  )

// What is next on a project: first what waits for this person, as their Inbox has it, then
// what the project itself waits on, and for whom.
export function NextPanel({
  parts,
  count,
  counted,
  rows,
  step,
  reader,
  today,
}: {
  parts: readonly DialPart[]
  count: string
  counted: string
  // The rows of the Inbox that are of this project, in their order.
  rows: readonly InboxRow[]
  step?: ProjectStep
  reader: StepReader
  // The day in UTC.
  today: string
}) {
  const shown = rows.slice(0, MOST)
  const more = rows.length - shown.length
  // Said once: not again under a row that opens the same page.
  const isSaid = shown.some(({ path }) => path === step?.href)

  return (
    <DialPanel
      title="What is next"
      parts={parts}
      count={count}
      counted={counted}
    >
      <ul>
        {shown.map((row, index) => (
          <LookNextRow
            key={row.id}
            href={row.path}
            title={row.what}
            opens={index === 0 ? openNames[row.kind] : undefined}
            isMain
          >
            {row.text && (
              <span className="line-clamp-2 [overflow-wrap:anywhere]">
                {row.text}
              </span>
            )}
            {row.due && (
              <span
                className={cn(
                  "tabular-nums",
                  isPassed(row, today) && "look-ink-wrong"
                )}
              >
                Due {shownDay(row.due)}
                {isPassed(row, today) && ", passed"}
              </span>
            )}
          </LookNextRow>
        ))}
        {more > 0 && (
          <LookNextRow href={INBOX_PATH} title={`${more} more in Inbox`} />
        )}
        {step && !isSaid && (
          <LookNextRow
            href={step.href}
            title={step.title}
            opens={
              shown.length > 0
                ? undefined
                : step.state
                  ? "Open phase"
                  : `Open ${step.title}`
            }
            isMain={canAct(step.actor, reader)}
          >
            <StepWords step={step} />
          </LookNextRow>
        )}
      </ul>
    </DialPanel>
  )
}
