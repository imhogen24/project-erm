import {
  ArrowUpIcon,
  AtIcon,
  CalendarBlankIcon,
  CaretRightIcon,
  ChatCircleIcon,
  ListChecksIcon,
  LockSimpleIcon,
  RulerIcon,
  SquaresFourIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr"
import { Fragment, type CSSProperties } from "react"

import { LookFace } from "@/components/look/face"
import { LookChip, LookPanel, LookRow } from "@/components/look/panel"
import { LookRing } from "@/components/look/ring"
import { LookScene } from "@/components/look/scene"
import { MachinePicture } from "@/components/website/machine/machine-picture"
import { DEMO_TEAM, DEMO_TITLE, DEMO_TRACK } from "@/lib/demo-project"
import { phaseTitle, routes } from "@/lib/project-routes"
import { MASTER_SPEC } from "@/lib/tool-id"
import {
  COMMENTED_ROW,
  openChecks,
  sampleTree,
  type Pictures,
} from "@/lib/website-pictures"

const pages = [
  { name: "Overview", Icon: SquaresFourIcon },
  { name: "Work", Icon: ListChecksIcon },
  { name: "Team", Icon: UsersThreeIcon },
  { name: "Calendar", Icon: CalendarBlankIcon },
]

const { phases, mark } = routes[DEMO_TRACK]

const checks = openChecks()

const passed = checks.filter(({ problem }) => !problem).length / checks.length

// How far each phase is: approved, in the open one as far as its checks, then nothing.
const parts = [1, passed]

// The screens of the first phase, up to the one in the window.
const { tools } = sampleTree()[0]!

const at = tools.findIndex(({ toolId }) => toolId === MASTER_SPEC)

const screen = tools[at]!

const screens = tools.slice(0, at + 1)

function SideTree() {
  return (
    <div className="hidden w-60 shrink-0 flex-col gap-4 px-2 py-3 md:flex lg:hidden xl:flex">
      <div className="flex items-center gap-2 px-2 text-[0.8125rem] font-medium text-foreground">
        <span className="rounded-[0.375rem] bg-(--look-fill-hover) px-1.5 py-0.5 text-xs">
          {mark}
        </span>
        <span className="truncate">{DEMO_TITLE}</span>
      </div>
      <div>
        {pages.map(({ name, Icon }) => (
          <LookRow key={name}>
            <Icon className="size-3.5" />
            {name}
          </LookRow>
        ))}
      </div>
      <div>
        <p className="px-2 pb-1 text-xs">Phases</p>
        {phases.map((phase, index) => (
          <div key={phase.number}>
            <LookRow>
              <LookRing part={parts[index] ?? 0} />
              <span className="truncate">{phase.name}</span>
            </LookRow>
            {index === 0 && (
              <div className="ml-[0.9375rem] border-l border-(--look-panel-line) pl-2">
                {screens.map(({ toolId, name }) => (
                  <LookRow key={toolId} isChosen={toolId === MASTER_SPEC}>
                    <span className="truncate">{name}</span>
                  </LookRow>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function Specification({ groups }: { groups: Pictures["groups"] }) {
  return (
    <LookPanel className="relative m-2 flex min-w-0 flex-1 flex-col md:ml-0 lg:ml-2 xl:ml-0">
      <div className="hidden h-12 shrink-0 items-center gap-2 border-b border-(--look-panel-line) px-4 text-[0.8125rem] lg:flex">
        <LookRing part={1} />
        <span className="truncate">{phaseTitle(phases[0]!)}</span>
        <CaretRightIcon className="size-3 shrink-0" />
        <span className="shrink-0 text-foreground">Specification</span>
      </div>
      <div className="mt-auto px-3 md:px-8 lg:mt-0 lg:max-w-[25rem] lg:pt-9 xl:max-w-[29.5rem]">
        <RulerIcon className="mb-4 size-6" />
        <p className="text-xl leading-7 font-semibold tracking-[-0.015em] text-foreground">
          {screen.name}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <LookChip>
            <LockSimpleIcon className="size-3.5" />
            Locked
          </LookChip>
          <span className="flex -space-x-1.5 pl-1">
            {DEMO_TEAM.map(({ name }) => (
              <LookFace key={name} name={name} className="size-6" />
            ))}
          </span>
        </div>
        <div className="mt-6 flex flex-col gap-4">
          {groups.map(({ name, count, rows }) => (
            <div key={name}>
              <p className="flex gap-2 px-2 pb-1 text-xs">
                <span className="text-foreground">{name}</span>
                {count}
              </p>
              {rows.map(({ id, parameter, target, unit }) => (
                <LookRow key={id} isChosen={id === COMMENTED_ROW}>
                  <span className="w-13 shrink-0 text-xs tabular-nums">
                    {id}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{parameter}</span>
                  {id === COMMENTED_ROW && (
                    <ChatCircleIcon weight="fill" className="size-3.5" />
                  )}
                  <span className="shrink-0 text-xs text-foreground tabular-nums">
                    {target} {unit}
                  </span>
                </LookRow>
              ))}
            </div>
          ))}
        </div>
      </div>
    </LookPanel>
  )
}

// The line on the floor beside the machine, as wide as the machine is: from the back foot
// to the front one, in hundredths of the picture (scripts/machine/scenes.py, `opening`).
const WIDTH_LINE = "M33.7 56.8L4 71.2M31.5 55.9L35.9 57.7M1.8 70.3L6.2 72.1"

// The sample's machine as a photo of the finished thing. Its width lights up with the
// answer that names it, and is read from there.
function StandingMachine({ comment }: { comment: Pictures["comment"] }) {
  const width = comment.comments[1]!.parts.map(({ text }) => text)
    .join("")
    .match(/\d+ mm/)![0]

  return (
    <div className="stage-machine">
      <div className="stage-size">
        <svg aria-hidden viewBox="0 0 100 96">
          <path d={WIDTH_LINE} />
        </svg>
        <span>{width}</span>
      </div>
      <MachinePicture
        name="opening"
        isFirst
        sizes="(min-width: 1280px) 46rem, (min-width: 1024px) 32rem, (min-width: 768px) 29rem, 21.5rem"
      />
    </div>
  )
}

function Answer({ comment }: { comment: Pictures["comment"] }) {
  const [question, answer] = comment.comments

  // A number and its unit are one word, so no line ends between them.
  const words = answer!.parts
    .map(({ text }) => text)
    .join("")
    .split(/(?<!\d) | (?!mm\b)/)

  return (
    <LookPanel
      step={3}
      className="stage-answer mx-2 p-1.5 sm:mx-auto sm:max-w-[27rem] lg:mx-0"
    >
      <div className="flex gap-3 px-2.5 pt-3 pb-4">
        <LookFace name={question!.name} size="large" />
        <div className="min-w-0">
          <p className="text-[0.8125rem] leading-5">
            <span className="font-medium text-foreground">
              {question!.name}
            </span>{" "}
            <span className="whitespace-nowrap">on {comment.row}</span>
          </p>
          <p className="text-[0.9375rem] leading-6 text-foreground">
            {question!.parts.map(({ text, isMention }) =>
              isMention ? (
                <span key={text} className="font-medium">
                  {text}
                </span>
              ) : (
                text
              )
            )}
          </p>
        </div>
      </div>
      <LookPanel
        className="bg-none p-3"
        style={{ background: "var(--look-panel-1)" }}
      >
        <p className="min-h-12 text-[0.9375rem] leading-6 text-foreground">
          {words.map((word, index) => (
            // The space stands outside the word, or the line has no place to break.
            <Fragment key={`${index}-${word}`}>
              <span
                className="stage-word whitespace-nowrap"
                // SAFETY: React hands a custom property to the DOM untouched.
                style={{ "--at": index } as CSSProperties}
              >
                {word}
                {index === words.length - 1 && (
                  <span className="stage-caret ml-0.5 inline-block h-4.5 w-px translate-y-0.75 bg-foreground" />
                )}
              </span>{" "}
            </Fragment>
          ))}
        </p>
        <div className="mt-2 flex items-center gap-3">
          <LookFace name={answer!.name} />
          <span className="text-[0.8125rem]">{answer!.name}</span>
          <AtIcon className="ml-auto size-4" />
          <span className="flex size-7 items-center justify-center rounded-full bg-foreground text-background">
            <ArrowUpIcon weight="bold" className="size-3.5" />
          </span>
        </div>
      </LookPanel>
    </LookPanel>
  )
}

// The opening: the sample's machine stands finished on the app and out of it. The
// supervisor asks whether it fits through a door, and the team answers.
export function OpeningScene({ groups, comment }: Pictures) {
  return (
    <LookScene
      says={`The sample project ${DEMO_TITLE} in Academy, and its machine, finished in steel. The supervisor asks if it fits through a workshop door, and a student answers that the hopper lifts off.`}
    >
      <div className="stage">
        <StandingMachine comment={comment} />
        <div className="stage-window look-sink-foot pt-4 [--sink-foot:60%]">
          <div className="look-window max-lg:h-full">
            <LookPanel
              step={1}
              className="flex overflow-hidden max-lg:h-full lg:h-[41rem]"
            >
              <SideTree />
              <Specification groups={groups} />
            </LookPanel>
          </div>
        </div>
        <Answer comment={comment} />
      </div>
    </LookScene>
  )
}
