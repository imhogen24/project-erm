import {
  FilePdfIcon,
  BracketsCurlyIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react/ssr"
import type { CSSProperties } from "react"

import { cn } from "@imhogen/ui/lib/utils"
import { LookDial } from "@/components/look/dial"
import { LookFace } from "@/components/look/face"
import { LookChip, LookPanel, LookRow } from "@/components/look/panel"
import { LookRing } from "@/components/look/ring"
import { LookScene } from "@/components/look/scene"
import { Machine, MachineSheet } from "@/components/website/machine/machine"
import { DEMO_TRACK } from "@/lib/demo-project"
import { routes } from "@/lib/project-routes"
import { findStandards, standards } from "@/lib/standards"
import { phaseApproval, teamMembers } from "@/lib/website-pictures"
import {
  reportSpecifications,
  sampleName,
  statusLines,
} from "@/lib/website-sample"

const { phases } = routes[DEMO_TRACK]

const said = statusLines()

const isApproved = (index: number) => said[index]?.state === "approved"

const approved = phases.filter((_, index) => isApproved(index)).length

// The road of the sample project: one phase approved, the next one open, and the moment the
// supervisor approved it.
export function PhasesScene() {
  const supervisor = phaseApproval().find(({ isSupervisor }) => isSupervisor)!

  return (
    <LookScene className="free-scene look-sink [--sink-foot:62%] [--sink-right:86%]">
      <div className="free-dial absolute top-1/2 left-(--look-pad) -translate-y-1/2 max-sm:hidden">
        <LookDial
          size="large"
          parts={phases.map((_, index) =>
            isApproved(index) ? "done" : index === approved ? "open" : "waiting"
          )}
        >
          <span className="text-[1.75rem] leading-8 font-medium tracking-tight text-foreground">
            {approved} of {phases.length}
          </span>
          <span className="look-small">approved</span>
        </LookDial>
      </div>
      <LookPanel className="absolute top-12 right-0 left-(--look-pad) flex flex-col gap-1 p-3 sm:right-(--look-pad) sm:left-[18rem] sm:max-w-[24rem]">
        {phases.map(({ number, name }, index) => (
          <LookRow key={number} isChosen={index === approved}>
            <LookRing
              part={isApproved(index) ? 1 : index === approved ? 0.5 : 0}
            />
            <span className={cn(index <= approved && "text-foreground")}>
              {name}
            </span>
            <span className="ml-auto pr-6 sm:pr-0">P{number}</span>
          </LookRow>
        ))}
      </LookPanel>
      <LookPanel
        step={3}
        className="absolute top-31 right-4 flex items-center gap-3 p-3.5 pr-5 max-xl:hidden xl:right-8"
      >
        <LookFace name={supervisor.name} size="large" />
        <div className="look-small">
          <p className="look-name">{supervisor.name}</p>
          <p>
            Approved P{phases[0]!.number}, {supervisor.date}
          </p>
        </div>
      </LookPanel>
    </LookScene>
  )
}

const places = [
  [-7.25, -5.5],
  [7.25, -5.5],
  [-7.25, 5.25],
  [7.25, 5.25],
] as const

// SAFETY: React hands a custom property to the DOM untouched; CSSProperties only leaves it
// out of its list of known names.
const placedAt = ([x, y]: (typeof places)[number]) =>
  ({ "--x": `${x}rem`, "--y": `${y}rem` }) as CSSProperties

// The sample's four students around the one machine they make.
export const TeamScene = () => (
  <LookScene className="free-scene">
    <span className="free-orbit size-44" />
    <span className="free-orbit size-72 opacity-60" />
    <span className="free-orbit size-[27rem] opacity-30" />
    <MachineSheet
      box={[-80, -78, 190, 184]}
      className="free-machine [--draw-width:0.6px]"
    >
      <Machine />
    </MachineSheet>
    {teamMembers()
      .slice(0, places.length)
      .map(({ name, role }, index) => (
        <div
          key={name}
          className="free-member look-small"
          style={placedAt(places[index]!)}
        >
          <LookFace
            name={name}
            size="large"
            className="size-10 [--face:var(--look-panel-3)]"
          />
          <p className="w-32">
            <span className="look-name block">{name}</span>
            {role}
          </p>
        </div>
      ))}
  </LookScene>
)

const SEARCH = "safety"

// Somebody looks a standard up while they work.
export const StandardsScene = () => (
  <LookScene className="free-scene look-sink [--sink-foot:55%] [--sink-right:80%]">
    <LookPanel
      step={3}
      className="absolute top-8 right-(--look-pad) left-(--look-pad) p-2"
    >
      <div className="mb-2 flex h-10 items-center gap-2.5 border-b border-(--look-panel-line) px-2.5 text-[0.9375rem] text-foreground">
        <MagnifyingGlassIcon className="size-4 text-(--look-quiet)" />
        <span>
          {SEARCH}
          <span className="stage-caret ml-px inline-block h-4 w-px bg-foreground align-middle" />
        </span>
      </div>
      {findStandards(standards, SEARCH, "All")
        .slice(0, 6)
        .map(({ code, name }, index) => (
          <LookRow
            key={name}
            isChosen={index === 0}
            className="min-h-11 items-center"
          >
            <span className="min-w-0">
              <span className="look-name block">{code ?? name}</span>
              {code && <span className="block truncate">{name}</span>}
            </span>
          </LookRow>
        ))}
    </LookPanel>
  </LookScene>
)

// The answers as a file of data, and the same screen as a PDF with the watermark of
// Academy Free over it.
export function DataScene({ watermark }: { watermark?: string }) {
  const rows = reportSpecifications(12)

  return (
    <LookScene className="free-scene look-sink-foot [--sink-foot:76%]">
      <LookPanel className="absolute top-8 left-(--look-pad) w-[30rem] p-4 pr-0 max-sm:hidden">
        <LookChip className="mb-4">
          <BracketsCurlyIcon className="size-3.5" />
          Data
        </LookChip>
        <div className="look-small flex flex-col">
          {rows.slice(0, 4).map(({ id, target, method }) => (
            <p key={id} className="whitespace-pre">
              <span className="opacity-60">{"{ "}</span>
              <span className="text-foreground">{id}</span>
              {"\n    target: "}
              <span className="text-foreground">{target}</span>
              {"\n    method: "}
              <span className="text-foreground">{method}</span>
              <span className="opacity-60">{" }"}</span>
            </p>
          ))}
        </div>
      </LookPanel>
      <div className="look-light free-paper absolute top-10 left-1/2 h-[32rem] w-[min(23rem,calc(100%-3.5rem))] -translate-x-1/2 rotate-3 overflow-hidden rounded-sm p-5 sm:right-24 sm:left-auto sm:translate-x-0 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="look-body look-name">Master Design Spec</p>
            <p className="look-small mt-0.5">{sampleName}</p>
          </div>
          <FilePdfIcon className="mt-0.5 size-5 shrink-0 text-foreground" />
        </div>
        <div className="mt-5 flex flex-col gap-1.5 text-[0.6875rem] leading-4">
          {rows.map(({ id, parameter, target, unit }) => (
            <p key={id} className="flex gap-2 sm:gap-3">
              <span className="w-10 shrink-0 whitespace-nowrap text-foreground">
                {id}
              </span>
              <span className="min-w-0 flex-1 truncate">{parameter}</span>
              <span className="shrink-0 text-foreground">
                {target} {unit === "-" ? "" : unit}
              </span>
            </p>
          ))}
        </div>
        {watermark && <span className="free-watermark">{watermark}</span>}
      </div>
    </LookScene>
  )
}
