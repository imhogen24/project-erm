"use client"

import {
  CaretRightIcon,
  CheckIcon,
  LockSimpleIcon,
  PaperPlaneTiltIcon,
  PencilSimpleIcon,
} from "@phosphor-icons/react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState, type ReactNode } from "react"

import type { ToolState } from "@imhogen/engine/projects/projects"
import { stateLabel } from "@imhogen/ui/components/state-badge"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@imhogen/ui/components/ui/collapsible"
import { cn } from "@imhogen/ui/lib/utils"
import { PhaseRing } from "@/components/look/phase-ring"
import type { PhaseFolder } from "@/lib/phase-tree"

const NOT_OPEN = "Not open yet"

const marks = {
  notStarted: undefined,
  draft: PencilSimpleIcon,
  submitted: PaperPlaneTiltIcon,
  approved: CheckIcon,
  locked: LockSimpleIcon,
} satisfies Record<ToolState, typeof CheckIcon | undefined>

// A folder that opens and closes: a phase with its ring, or the chapters of the thesis.
function Branch({
  name,
  startsOpen,
  title,
  icon,
  children,
}: {
  name: string
  startsOpen: boolean
  // Its whole name and where it stands, also read out after the name.
  title: string
  icon?: ReactNode
  children: ReactNode
}) {
  const [isOpen, setOpen] = useState(startsOpen)

  return (
    <Collapsible open={isOpen} onOpenChange={setOpen}>
      <CollapsibleTrigger className="look-tree-phase" title={title}>
        {icon}
        <span className="min-w-0 truncate">{name}</span>
        <CaretRightIcon
          aria-hidden
          className={cn(
            "look-tree-caret ml-auto size-3 shrink-0 transition-transform duration-150",
            isOpen && "rotate-90"
          )}
        />
      </CollapsibleTrigger>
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

// A page of a phase, or a grey row of the same height until its phase opens.
function Row({
  href,
  name,
  state,
  shut,
  isCurrent,
}: {
  href?: string
  name: string
  // Where a screen stands. A page of the phase itself has none.
  state?: ToolState
  // Why it is no link.
  shut: string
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
        <span className="sr-only">{shut}: </span>
        <span className="min-w-0 flex-1 truncate">{name}</span>
      </span>
    )
  }

  const Mark = state && marks[state]

  return (
    <Link
      href={href}
      aria-current={isCurrent ? "page" : undefined}
      title={state ? `${name}, ${stateLabel(state)}` : undefined}
      className="nav-tool"
    >
      {state && <span className="sr-only">{stateLabel(state)}: </span>}
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {Mark && <Mark aria-hidden className="size-3 shrink-0 opacity-70" />}
    </Link>
  )
}

// The phases of a project's route as a tree, each with a ring for where it stands. The
// phase of the open page starts open, and on other pages the one that opened last.
export function LookPhaseTree({
  phases,
  startsOpen,
  basePath,
  empty,
}: {
  phases: readonly PhaseFolder[]
  startsOpen?: string
  // Before `/tools/<screen>`, such as "/projects/<id>".
  basePath: string
  // What a phase without a screen says.
  empty: string
}) {
  const pathname = usePathname()
  const toolHref = (toolId: string) => `${basePath}/tools/${toolId}`

  const open =
    phases.find(
      ({ page, morePages, tools }) =>
        // A page under it too, such as an earlier version of the phase.
        (page && `${pathname}/`.startsWith(`${page.href}/`)) ||
        morePages?.some(({ href }) => href === pathname) ||
        tools.some(({ toolId }) => toolHref(toolId) === pathname)
    ) ??
    phases.find(({ id }) => id === startsOpen) ??
    phases[0]

  return (
    <div
      // Begins again on the page of another phase, whose folder is then the open one.
      key={open?.id}
      role="group"
      aria-label="Phases"
    >
      {phases.map((phase) => {
        const shut = phase.shut ?? NOT_OPEN

        const row = (tool: PhaseFolder["tools"][number]) => (
          <Row
            key={tool.toolId}
            href={tool.open ? toolHref(tool.toolId) : undefined}
            name={tool.name}
            state={tool.state}
            shut={shut}
            isCurrent={toolHref(tool.toolId) === pathname}
          />
        )

        return (
          <Branch
            key={phase.id}
            name={phase.label}
            startsOpen={phase === open}
            title={`${phase.title}, ${phase.stateName}`}
            icon={<PhaseRing state={phase.state} />}
          >
            {phase.page && (
              <Row
                href={phase.page.href}
                name={phase.page.label}
                shut={shut}
                isCurrent={phase.page.href === pathname}
              />
            )}
            {phase.morePages?.map((page) => (
              <Row
                key={page.href}
                href={page.open ? page.href : undefined}
                name={page.label}
                shut={shut}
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
    </div>
  )
}
