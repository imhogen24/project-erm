import { CaretDownIcon, CheckIcon, FlaskIcon } from "@phosphor-icons/react/ssr"

import { LookPanel, LookRow } from "@/components/look/panel"
import { LookScene } from "@/components/look/scene"
import { comparisons } from "@/lib/spec-lists"
import { reportSpecifications } from "@/lib/website-sample"

const BOX =
  "flex h-9 items-center gap-2 rounded-(--look-row-radius) border border-(--look-panel-line) bg-(--look-fill) px-3 text-foreground"

// One requirement as it is written: what, how much, and how it will be tested. The list of
// comparisons is open.
export function RequirementScene() {
  const [first] = reportSpecifications(1)
  const { id, parameter, target, unit, method } = first!
  const chosen = comparisons.find((each) => target.startsWith(each))!

  return (
    <LookScene className="look-sink relative h-[27rem] overflow-hidden pl-(--look-pad) [--sink-foot:70%] [--sink-right:78%]">
      <LookPanel className="relative mt-10 h-[25rem] w-[25rem] p-5 text-[0.8125rem] leading-5">
        <p className="text-xs">{id}</p>
        <p className="mt-1 w-64 text-[0.9375rem] leading-6 font-medium text-foreground">
          {parameter}
        </p>
        <p className="mt-6 pb-2 text-xs">Target</p>
        <div className="flex gap-2">
          <span className={`${BOX} w-32 justify-between`}>
            {chosen}
            <CaretDownIcon className="size-3" />
          </span>
          <span className={`${BOX} tabular-nums`}>
            {target.replace(`${chosen} `, "")}
          </span>
          <span className={BOX}>{unit}</span>
        </div>
        <LookPanel
          step={3}
          className="absolute top-[11.25rem] left-5 z-1 w-44 p-1 max-sm:w-36"
        >
          {comparisons.map((each) => (
            <LookRow key={each} isChosen={each === chosen}>
              {each}
              {each === chosen && (
                <CheckIcon weight="bold" className="ml-auto size-3.5" />
              )}
            </LookRow>
          ))}
        </LookPanel>
        {/* On a phone in two lines beside the list, so no word runs past the edge. */}
        <div className="mt-5 ml-48 max-sm:ml-40">
          <p className="pb-2 text-xs">Test</p>
          <p className="flex items-center gap-2 text-foreground max-sm:w-26 max-sm:items-start sm:whitespace-nowrap">
            <FlaskIcon className="size-4 shrink-0 max-sm:mt-0.5" />
            {method}
          </p>
        </div>
      </LookPanel>
    </LookScene>
  )
}
