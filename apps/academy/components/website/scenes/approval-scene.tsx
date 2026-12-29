import { CheckIcon, CursorIcon } from "@phosphor-icons/react/ssr"

import { cn } from "@imhogen/ui/lib/utils"
import { LookFace } from "@/components/look/face"
import { LookChip, LookPanel } from "@/components/look/panel"
import { LookRing } from "@/components/look/ring"
import { LookScene } from "@/components/look/scene"
import { DEMO_TRACK } from "@/lib/demo-project"
import { phaseTitle, routes } from "@/lib/project-routes"
import { phaseApproval } from "@/lib/website-pictures"

const [first, second] = routes[DEMO_TRACK].phases

// The lines of the students that run together into the supervisor's.
function Together() {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="h-10 w-full lg:h-44 lg:w-auto lg:flex-1"
      fill="none"
      stroke="var(--look-line-strong)"
    >
      <path
        className="hidden lg:block"
        d="M0 14C60 14 40 50 100 50M0 50H100M0 86C60 86 40 50 100 50"
        vectorEffect="non-scaling-stroke"
      />
      <path
        className="lg:hidden"
        d="M50 0V100"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

// The line the supervisor has opened.
const Opened = ({ className }: { className?: string }) => (
  <div
    className={cn(
      "relative h-10 w-px overflow-hidden bg-(--look-mark) lg:h-px lg:w-auto lg:flex-1",
      className
    )}
  >
    <span className="passes absolute inset-y-0 left-0 hidden w-1/3 bg-linear-to-r from-transparent via-foreground to-transparent lg:motion-safe:block" />
  </div>
)

// How a phase is approved: the students sign, their lines run together at the supervisor,
// and an orange one leads on to the phase that opens.
export function ApprovalScene() {
  const all = phaseApproval()
  const students = all.filter(({ isSupervisor }) => !isSupervisor)
  const supervisor = all.find(({ isSupervisor }) => isSupervisor)!

  return (
    <LookScene className="flex flex-col items-center px-(--look-pad) pt-12 pb-6 text-[0.8125rem] leading-5 lg:flex-row lg:pt-16 lg:pb-10">
      <div className="flex w-full max-w-76 flex-col gap-2 lg:w-60 lg:shrink-0 xl:w-72">
        {students.map(({ key, name, role, date }) => (
          <LookPanel key={key} className="flex h-15 items-center gap-3 px-3.5">
            <LookFace name={name} size="large" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-foreground">{name}</span>
              <span className="block truncate text-xs">{role}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-xs lg:max-xl:hidden">
              <CheckIcon weight="bold" className="size-3" />
              {date}
            </span>
          </LookPanel>
        ))}
      </div>
      <Together />
      <LookPanel
        step={3}
        className="relative w-full max-w-76 shrink-0 p-4 lg:w-72 xl:w-80"
      >
        <div className="flex items-center gap-3">
          <LookFace name={supervisor.name} size="large" />
          <span>
            <span className="block font-medium text-foreground">
              {supervisor.name}
            </span>
            <span className="block text-xs">{supervisor.role}</span>
          </span>
        </div>
        <p className="mt-4 text-[0.9375rem] font-medium text-foreground">
          {phaseTitle(first!)}
        </p>
        <p className="mt-0.5 text-xs">
          {students.length} of {students.length} students signed
        </p>
        <div className="mt-5 flex gap-2 font-medium">
          <span className="flex h-8 items-center rounded-full bg-(--look-fill) px-3.5 text-foreground">
            Send back
          </span>
          <span className="relative flex h-8 items-center rounded-full bg-foreground px-3.5 text-background shadow-[0_0_2.5rem_0.25rem_var(--look-glow)]">
            Approve
            <CursorIcon
              weight="fill"
              className="absolute -right-2 -bottom-3.5 size-5 text-foreground [&_path]:stroke-background [&_path]:[stroke-width:10]"
            />
          </span>
        </div>
      </LookPanel>
      <Opened />
      <LookChip className="z-1 hidden bg-(--look-panel-2) lg:inline-flex">
        <CheckIcon weight="bold" className="size-3 text-(--look-mark)" />
        {supervisor.date}
      </LookChip>
      <Opened className="hidden lg:block" />
      <LookPanel className="w-full max-w-76 shrink-0 p-4 shadow-[0_0_5rem_0_var(--look-glow)] lg:w-48 xl:w-60">
        <LookRing part={0.01} className="size-5" />
        <p className="mt-5 text-[0.9375rem] font-medium text-foreground">
          {phaseTitle(second!)}
        </p>
        <p className="mt-0.5 text-xs">Open</p>
      </LookPanel>
    </LookScene>
  )
}
