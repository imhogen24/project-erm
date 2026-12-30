import { CaretRightIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"
import type { ReactNode } from "react"

import { shownDay } from "@imhogen/engine/fields/shown-day"
import { cn } from "@imhogen/ui/lib/utils"
import { LookDial, type DialPart } from "@/components/look/dial"
import { LookPanel } from "@/components/look/panel"
import { PhaseRing } from "@/components/look/phase-ring"
import { LookRing } from "@/components/look/ring"
import { isPassed, type InboxRow } from "@/lib/inbox"
import {
  canAct,
  openNames,
  type ProjectStep,
  type StepReader,
} from "@/lib/next-step"
import { phaseStateNames } from "@/lib/phase-state"
import { INBOX_PATH } from "@/lib/project-paths"

// As many as fit beside the dial. The Inbox has them all.
const MOST = 3

// The dial of a project beside what is said about it: the one panel of a page that lies
// over the others, on the page's only glow.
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
    <LookPanel
      step={3}
      role="region"
      aria-label={title}
      className="look-next @container"
    >
      <div className="flex flex-col gap-4 p-4 @2xl:flex-row @2xl:items-center @2xl:gap-8 @2xl:p-6">
        <div className="flex items-center gap-4">
          <LookDial parts={parts} size="large" className="@2xl:w-32">
            <strong>{count}</strong>
            <span>{counted}</span>
          </LookDial>
          <h2 className="text-base font-medium @2xl:hidden">{title}</h2>
        </div>
        <div className="min-w-0 flex-1">
          <h2
            aria-hidden
            className="mb-1 hidden text-sm font-normal text-muted-foreground @2xl:block"
          >
            {title}
          </h2>
          {children}
        </div>
      </div>
    </LookPanel>
  )
}

function Row({
  href,
  title,
  isFirst,
  opens,
  isMain,
  mark,
  children,
}: {
  href: string
  title: string
  isFirst: boolean
  // What the button says. Without one a caret stands there.
  opens?: string
  isMain: boolean
  mark?: ReactNode
  children?: ReactNode
}) {
  return (
    <li className="look-next-row">
      <Link href={href} className="look-next-link">
        {mark}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            className={cn(
              "[overflow-wrap:anywhere] text-foreground",
              isFirst
                ? "text-[1.0625rem] leading-6 font-medium tracking-[-0.01em]"
                : "text-sm"
            )}
          >
            {title}
          </span>
          {children}
        </span>
        {opens ? (
          <span aria-hidden data-main={isMain} className="look-pill">
            {opens}
          </span>
        ) : (
          <CaretRightIcon aria-hidden className="size-4 shrink-0" />
        )}
      </Link>
    </li>
  )
}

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
          <Row
            key={row.id}
            href={row.path}
            title={row.what}
            isFirst={index === 0}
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
                  isPassed(row, today) && "text-destructive"
                )}
              >
                Due {shownDay(row.due)}
                {isPassed(row, today) && ", passed"}
              </span>
            )}
          </Row>
        ))}
        {more > 0 && (
          <li className="look-next-row">
            <Link href={INBOX_PATH} className="look-next-link">
              <span className="flex-1">{more} more in Inbox</span>
              <CaretRightIcon aria-hidden className="size-4 shrink-0" />
            </Link>
          </li>
        )}
        {step && !isSaid && (
          <Row
            href={step.href}
            title={step.title}
            isFirst={shown.length === 0}
            opens={
              shown.length === 0
                ? step.state
                  ? "Open phase"
                  : `Open ${step.title}`
                : undefined
            }
            isMain={canAct(step.actor, reader)}
            mark={
              shown.length === 0 ? undefined : step.state ? (
                <PhaseRing state={step.state} className="mt-0.5 self-start" />
              ) : (
                <LookRing part={0} className="mt-0.5 self-start" />
              )
            }
          >
            <span>
              {step.state && `${phaseStateNames[step.state]}. `}
              {step.says}
            </span>
          </Row>
        )}
      </ul>
    </DialPanel>
  )
}
