"use client"

import { CaretRightIcon } from "@phosphor-icons/react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState, type ReactNode } from "react"

import type { ToolState } from "@imhogen/engine/projects/projects"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@imhogen/ui/components/ui/collapsible"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@imhogen/ui/components/ui/tooltip"
import { cn } from "@imhogen/ui/lib/utils"
import { StateRing } from "@/components/look/state"
import { isApproved } from "@/lib/phase-state"
import type { PhaseFolder } from "@/lib/phase-tree"
import { wordOf } from "@/lib/states"

// The room of a ring before a name that has no state of its own, so all names start on one
// edge.
const NoRing = () => <span aria-hidden className="look-ring-room" />

// A folder that opens and closes: a phase with its ring, or the chapters of the thesis.
function Branch({
  name,
  startsOpen,
  title,
  icon,
  note,
  isNoteInside = false,
  children,
}: {
  name: string
  startsOpen: boolean
  // Its whole name and where it stands, also read out after the name.
  title: string
  icon: ReactNode
  // A line under the name, always in view or only once the folder is open.
  note?: string
  isNoteInside?: boolean
  children: ReactNode
}) {
  const [isOpen, setOpen] = useState(startsOpen)
  const isNoted = note !== undefined && (isOpen || !isNoteInside)

  return (
    <Collapsible open={isOpen} onOpenChange={setOpen}>
      <CollapsibleTrigger className="look-tree-phase" title={title}>
        {icon}
        <span className="min-w-0 truncate">{name}</span>
        <CaretRightIcon
          aria-hidden
          className={cn(
            "look-tree-caret look-icon ml-auto",
            isOpen && "rotate-90"
          )}
        />
      </CollapsibleTrigger>
      {isNoted && <p className="look-tree-note">{note}</p>}
      <CollapsibleContent
        role="region"
        aria-label={name}
        className="look-tree-screens"
      >
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}

// A page of a phase, or a grey row of the same height until its phase opens. A screen has the
// ring of its state before its name. There is no room for the word, which is read out and
// stands in the row's title.
function Row({
  href,
  name,
  state,
  shut,
  shutAs,
  isCurrent,
}: {
  href?: string
  name: string
  // Where a screen stands. A page of the phase itself has none.
  state?: ToolState
  // Why it is no link, and the state of the phase that says so.
  shut: string
  shutAs: "not_open" | "skipped"
  isCurrent: boolean
}) {
  if (href === undefined) {
    return (
      <span
        aria-disabled="true"
        data-shut="true"
        title={`${name}, ${shut}`}
        className="nav-tool"
      >
        <StateRing kind="phase" is={shutAs} />
        <span className="sr-only">{shut}: </span>
        <span className="min-w-0 flex-1 truncate">{name}</span>
      </span>
    )
  }

  return (
    <Link
      href={href}
      aria-current={isCurrent ? "page" : undefined}
      title={state ? `${name}, ${wordOf("screen", state)}` : undefined}
      className="nav-tool"
    >
      {state ? <StateRing kind="screen" is={state} /> : <NoRing />}
      {state && <span className="sr-only">{wordOf("screen", state)}: </span>}
      <span className="min-w-0 flex-1 truncate">{name}</span>
    </Link>
  )
}

export type PhaseTreeProps = {
  phases: readonly PhaseFolder[]
  // The phase whose folder starts open on a page that belongs to none.
  startsOpen?: string
  // Before `/tools/<screen>`, such as "/projects/<id>".
  basePath: string
  // What a phase without a screen says.
  empty: string
}

// The phase that the open page belongs to.
const phaseAt = (
  pathname: string,
  { phases, basePath }: Pick<PhaseTreeProps, "phases" | "basePath">
) =>
  phases.find(
    ({ page, morePages, tools }) =>
      // A page under it too, such as an earlier version of the phase.
      (page && `${pathname}/`.startsWith(`${page.href}/`)) ||
      morePages?.some(({ href }) => href === pathname) ||
      tools.some(({ toolId }) => `${basePath}/tools/${toolId}` === pathname)
  )

// The tree folded away: the project's road as a slim strip, with the ring of each phase in
// its order, joined by a line that is lit as far as the phases are approved. Each ring says
// the phase's name and state and leads to its page.
export function LookPhaseStrip({ phases, basePath }: PhaseTreeProps) {
  const pathname = usePathname()
  const here = phaseAt(pathname, { phases, basePath })

  return (
    <TooltipProvider>
      <nav aria-label="Phases" className="look-strip-road">
        {phases.map((phase) => {
          const { id, title, state, page } = phase
          const name = `${title}, ${wordOf("phase", state)}`
          const ring = <StateRing kind="phase" is={state} />

          return (
            <Tooltip key={id}>
              <TooltipTrigger asChild>
                {page ? (
                  <Link
                    href={page.href}
                    aria-label={name}
                    aria-current={
                      phase !== here
                        ? undefined
                        : page.href === pathname
                          ? "page"
                          : "true"
                    }
                    data-passed={isApproved(state) || undefined}
                    className="look-strip-phase"
                  >
                    {ring}
                  </Link>
                ) : (
                  <span
                    role="img"
                    aria-label={name}
                    className="look-strip-phase"
                  >
                    {ring}
                  </span>
                )}
              </TooltipTrigger>
              <TooltipContent side="right">{name}</TooltipContent>
            </Tooltip>
          )
        })}
      </nav>
    </TooltipProvider>
  )
}

// The phases of a project's route as a tree, each with a ring for where it stands. The
// phase of the open page starts open, and on other pages the one that opened last.
export function LookPhaseTree({
  phases,
  startsOpen,
  basePath,
  empty,
}: PhaseTreeProps) {
  const pathname = usePathname()
  const toolHref = (toolId: string) => `${basePath}/tools/${toolId}`

  const open =
    phaseAt(pathname, { phases, basePath }) ??
    phases.find(({ id }) => id === startsOpen) ??
    phases[0]

  return (
    <nav
      // Begins again on the page of another phase, whose folder is then the open one.
      key={open?.id}
      aria-label="Phases"
    >
      {phases.map((phase) => {
        const shutAs = phase.state === "skipped" ? "skipped" : "not_open"
        const shut = wordOf("phase", shutAs)

        const row = (tool: PhaseFolder["tools"][number]) => (
          <Row
            key={tool.toolId}
            href={tool.open ? toolHref(tool.toolId) : undefined}
            name={tool.name}
            state={tool.state}
            shut={shut}
            shutAs={shutAs}
            isCurrent={toolHref(tool.toolId) === pathname}
          />
        )

        return (
          <Branch
            key={phase.id}
            name={phase.label}
            startsOpen={phase === open}
            title={`${phase.title}, ${wordOf("phase", phase.state)}`}
            icon={<StateRing kind="phase" is={phase.state} />}
            note={phase.note}
            // What opens a phase is asked for once somebody looks into it.
            isNoteInside={phase.state === "not_open"}
          >
            {phase.page && (
              <Row
                href={phase.page.href}
                name={phase.page.label}
                shut={shut}
                shutAs={shutAs}
                isCurrent={phase.page.href === pathname}
              />
            )}
            {phase.morePages?.map((page) => (
              <Row
                key={page.href}
                href={page.open ? page.href : undefined}
                name={page.label}
                shut={shut}
                shutAs={shutAs}
                isCurrent={page.href === pathname}
              />
            ))}
            {phase.tools.length === 0 && (
              <p className="nav-tool" data-shut="true">
                {empty}
              </p>
            )}
            {phase.tools.filter(({ folder }) => !folder).map(row)}
            {phase.folders?.map((folder) => {
              const inside = phase.tools.filter(
                (tool) => tool.folder === folder.id
              )

              return (
                <Branch
                  key={folder.id}
                  name={folder.label}
                  title={folder.label}
                  icon={<NoRing />}
                  startsOpen={inside.some(
                    ({ toolId }) => toolHref(toolId) === pathname
                  )}
                >
                  {inside.map(row)}
                </Branch>
              )
            })}
          </Branch>
        )
      })}
    </nav>
  )
}
