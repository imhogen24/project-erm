import { CheckIcon } from "@phosphor-icons/react/ssr"

import { LookPanel, LookRow } from "@/components/look/panel"
import { StateRing } from "@/components/look/state"
import { LookScene } from "@/components/look/scene"
import { openChecks } from "@/lib/website-pictures"

const RADIUS = 92

// Between two of the dial's pieces, as a part of the whole circle.
const GAP = 0.014

// The checks of the open phase: a dial with a piece for each, and their list. The one that
// is still open lies on top.
export function ChecksScene() {
  const checks = openChecks()
  const passed = checks.filter(({ problem }) => !problem)
  const open = checks.find(({ problem }) => problem)!
  const part = 1 / checks.length

  return (
    <LookScene className="look-sink relative h-[25rem] overflow-hidden [--sink-foot:80%] [--sink-right:62%] lg:max-xl:[--sink-right:85%]">
      <svg
        viewBox="-110 -110 220 220"
        className="absolute top-8 left-(--look-pad) size-56 sm:top-14 sm:size-64"
        fill="none"
      >
        {checks.map(({ id, problem }, index) => (
          <circle
            key={id}
            r={RADIUS}
            pathLength="1"
            strokeWidth="3.5"
            stroke={problem ? "var(--look-line-strong)" : "var(--look-mark)"}
            strokeDasharray={`${part - GAP} 1`}
            transform={`rotate(${-90 + (index * part + GAP / 2) * 360})`}
          />
        ))}
        <circle r="82" stroke="var(--look-panel-line)" />
        <text
          textAnchor="middle"
          y="6"
          fontSize="42"
          fontWeight="500"
          letterSpacing="-1.5"
          fill="var(--foreground)"
        >
          {passed.length} of {checks.length}
        </text>
        <text textAnchor="middle" y="30" fontSize="13" fill="var(--look-quiet)">
          checks passed
        </text>
      </svg>
      <div className="absolute top-[15.5rem] left-(--look-pad) w-96 text-[0.8125rem] sm:top-10 sm:left-[21rem]">
        {passed.map(({ id, check }) => (
          <LookRow
            key={id}
            className="hidden min-h-9 whitespace-nowrap sm:flex"
          >
            <CheckIcon weight="bold" className="size-3.5" />
            {check}
          </LookRow>
        ))}
        <LookPanel step={3} className="mt-2 w-76 p-4 sm:-ml-4">
          <p className="flex items-center gap-2.5 font-medium text-foreground">
            <StateRing kind="check" is="not_yet" />
            {open.check}
          </p>
          <p className="mt-1 pl-6 leading-5">
            Found {open.found}, needed {open.needed}. {open.problem}
          </p>
        </LookPanel>
      </div>
    </LookScene>
  )
}
