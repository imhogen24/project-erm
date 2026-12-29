import {
  FolderIcon,
  FolderOpenIcon,
  SealCheckIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react/ssr"

import { StateBadge } from "@imhogen/ui/components/state-badge"
import { ToolLock, ToolMark } from "@imhogen/ui/components/tool-mark"
import { LookPicture, LookWindow } from "@/components/look/picture"
import { PictureTable } from "@/components/website/pictures/picture-table"
import { StatusChip } from "@/components/website/status-chip"
import { DEMO_TITLE, DEMO_TRACK } from "@/lib/demo-project"
import { routes } from "@/lib/project-routes"
import { MASTER_SPEC, toolTitle } from "@/lib/tool-id"
import { sampleTree } from "@/lib/website-pictures"
import { reportSpecifications, statusLines } from "@/lib/website-sample"

const specScreen = () =>
  sampleTree()
    .flatMap(({ tools }) => tools)
    .find(({ toolId }) => toolId === MASTER_SPEC)!

const BOX = "border border-[var(--rule)] bg-background"

// The menu of the sample project, as DemoNav draws it, but without a link: one in a
// picture would fetch its page ahead.
function SideTree() {
  const phases = sampleTree()

  const open = phases.find(({ tools }) =>
    tools.some(({ toolId }) => toolId === MASTER_SPEC)
  )

  // The screens of the open phase up to the one in the window, so that all seven phases
  // stand above the fade.
  const screensOf = ({ tools }: (typeof phases)[number]) =>
    tools.slice(0, tools.findIndex(({ toolId }) => toolId === MASTER_SPEC) + 1)

  return (
    <div className={`${BOX} hidden w-68 shrink-0 md:block`}>
      <div className="nav-section border-b pb-3">
        <div className="project-card mt-0">
          <span className="option-mark">{routes[DEMO_TRACK].mark}</span>
          <span className="project-card-name">{DEMO_TITLE}</span>
        </div>
      </div>
      <div className="nav-section border-b pb-3">
        <span className="nav-link">
          <SquaresFourIcon className="nav-icon" />
          Overview
        </span>
      </div>
      <div className="nav-section gap-0">
        <p className="nav-group-title">Phases</p>
        {phases.map((phase) => {
          const Folder = phase === open ? FolderOpenIcon : FolderIcon

          return (
            <div key={phase.id}>
              <div className="nav-folder flex items-center text-foreground">
                <Folder className="size-4" />
                <span>{phase.label}</span>
              </div>
              {phase === open && (
                <div className="ml-4 flex flex-col border-l border-foreground/15 pl-2">
                  {phase.page && (
                    <span className="nav-tool">
                      <SealCheckIcon className="size-3 shrink-0" />
                      {phase.page.label}
                    </span>
                  )}
                  {screensOf(phase).map(({ toolId, name, state }) => (
                    <span
                      key={toolId}
                      aria-current={toolId === MASTER_SPEC ? "page" : undefined}
                      className="nav-tool"
                    >
                      <ToolMark state={state} />
                      <span className="min-w-0 flex-1 truncate">{name}</span>
                      <ToolLock state={state} />
                    </span>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// The master specification of the sample, with the first of its rows. On a phone its
// title stands over its state, and the first two columns fit, so that a row can be read.
function SpecSheet() {
  const screen = specScreen()

  return (
    <div className="flex w-[50rem] shrink-0 flex-col gap-3 [--id:5.5rem] [--parameter:13rem] sm:gap-4 sm:[--id:7rem] sm:[--parameter:17rem] xl:w-auto xl:min-w-0 xl:flex-1 xl:shrink">
      <div
        className={`${BOX} flex shrink-0 flex-col items-start gap-2 p-4 sm:h-16 sm:flex-row sm:items-center sm:gap-4 sm:px-6 sm:py-0`}
      >
        <p className="text-xl font-semibold tracking-tight text-foreground">
          {toolTitle(screen)}
        </p>
        <StateBadge state={screen.state} />
        <span className="ml-auto hidden text-sm text-muted-foreground sm:block">
          Sample project
        </span>
      </div>
      <div className={`${BOX} p-3 pb-0 sm:p-6 sm:pb-0`}>
        <PictureTable
          isGrid
          title="Master design specification"
          columns={[
            ["Spec ID", "var(--id)"],
            ["Specification Parameter", "minmax(var(--parameter), 2fr)"],
            ["Target", "minmax(10rem, 1fr)"],
            ["Unit", "6rem"],
            ["Verification Method", "minmax(14rem, 1.4fr)"],
          ]}
          rows={reportSpecifications(14).map(
            ({ id, parameter, target, unit, method }) => ({
              key: id,
              cells: [
                id,
                <span key="parameter" className="text-foreground">
                  {parameter}
                </span>,
                target,
                unit,
                method,
              ],
            })
          )}
        />
      </div>
    </div>
  )
}

// Where the phases of the sample stand, as on the project's overview. Not on a phone,
// where it would lie on the rows.
function PhasesPanel() {
  return (
    <div className="absolute right-4 bottom-10 hidden w-[29rem] overflow-hidden rounded-xl border border-(--look-line-strong) bg-popover shadow-2xl shadow-black/50 sm:block lg:-right-5 lg:bottom-16">
      <p className="border-b px-5 py-3 text-sm text-foreground">Phases</p>
      {statusLines().map(({ name, state, text }) => (
        <div
          key={name}
          className="flex h-13 items-center justify-between gap-2 px-5 text-sm not-last:border-b"
        >
          <span className="text-foreground">{name}</span>
          <StatusChip state={state}>{text}</StatusChip>
        </div>
      ))}
    </div>
  )
}

export function SpecWindow() {
  const where = statusLines()
    .map(({ name, text }) => `${name}: ${text}`)
    .join(". ")

  return (
    <LookPicture
      className="[--look-fade:80%] md:[--look-fade:88.5%]"
      says={`The sample project ${DEMO_TITLE} in Academy, with its seven phases and its master specification. ${where}.`}
    >
      <LookWindow over={<PhasesPanel />}>
        <div className="look-paper flex h-[33rem] gap-4 p-3 sm:h-[45rem] sm:p-4 md:h-[52rem]">
          <SideTree />
          <SpecSheet />
        </div>
      </LookWindow>
    </LookPicture>
  )
}
