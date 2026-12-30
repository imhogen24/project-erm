import { CheckIcon } from "@phosphor-icons/react/ssr"

import { cn } from "@imhogen/ui/lib/utils"
import { LookChip, LookPanel } from "@/components/look/panel"
import { LookScene } from "@/components/look/scene"
import { box, cylinder, outline } from "@/components/website/machine/iso"
import {
  Machine,
  MachineSheet,
  order,
  Surfaces,
} from "@/components/website/machine/machine"
import type { PartName } from "@/components/website/machine/parts"
import type { Pictures } from "@/lib/website-pictures"

// The cabinet of a controller, on the machine of the third concept.
const cabinet = [
  ...box([88, 58, 52.5], [30, 18, 44]),
  ...cylinder("y", [96, 76, 88], 2, 1),
  ...cylinder("y", [103, 76, 88], 2, 1),
]

// Which parts of the machine each concept has.
const drawnParts = new Map<string, readonly PartName[]>([
  ["C1", order],
  ["C2", ["frame", "motor", "deck", "peeler", "hopper"]],
  ["C3", ["frame", "deck", "chute", "grater", "peeler", "hopper"]],
])

const SHEET = [-80, -78, 190, 184] as const

// The three concepts as cards that go back into the dark, the best one in front.
export function ConceptsScene({ scores }: { scores: Pictures["scores"] }) {
  const most = Math.max(
    ...scores.criteria.flatMap(({ scores: each }) =>
      each.map(({ weighted }) => Number(weighted))
    )
  )

  return (
    <LookScene className="look-sink relative h-[27rem] overflow-hidden [--sink-foot:78%] [--sink-right:48%]">
      {scores.concepts.map(({ id, name, total, outcome }, index) => {
        const isWinner = outcome === "Winner"

        return (
          <LookPanel
            key={id}
            step={isWinner ? 3 : 2}
            className={cn(
              "absolute flex w-76 flex-col p-5 *:shrink-0",
              index === 0 && "top-10 left-(--look-pad) z-3 h-[25rem]",
              index === 1 &&
                "top-16 left-[19.5rem] z-2 h-[24rem] pl-9 md:left-[20.5rem]",
              index === 2 && "top-22 left-[38rem] z-1 h-[23rem] pl-12"
            )}
          >
            <div className="flex items-start justify-between">
              <LookChip>
                {id}
                {isWinner && (
                  <span className="flex items-center gap-1 font-normal">
                    <CheckIcon
                      weight="bold"
                      className="look-icon text-(--look-mark)"
                    />
                    {outcome}
                  </span>
                )}
              </LookChip>
              <span className="text-[1.75rem] leading-7 font-medium tracking-[-0.03em] text-foreground tabular-nums">
                {total}
              </span>
            </div>
            <MachineSheet
              box={SHEET}
              className="mx-auto mt-5 h-40 w-full [--draw-width:0.7px]"
            >
              <Machine only={drawnParts.get(id)} />
              {id === "C3" && (
                <>
                  <Surfaces surfaces={cabinet} />
                  <path
                    className="draw"
                    d={outline([
                      [94, 76, 60],
                      [112, 76, 60],
                      [112, 76, 80],
                      [94, 76, 80],
                    ])}
                  />
                </>
              )}
            </MachineSheet>
            <p className="mt-3 line-clamp-2 h-10 text-[0.8125rem] leading-5 font-medium text-foreground">
              {name}
            </p>
            <div className="mt-3 flex flex-col gap-1.5">
              {scores.criteria.map(({ row, criterion, scores: each }) => {
                const weighted = Number(
                  each.find((score) => score.id === id)?.weighted
                )

                return (
                  <div key={row} className="flex items-center gap-3 text-xs">
                    <span className="min-w-0 flex-1 truncate">{criterion}</span>
                    <span className="h-1 w-20 shrink-0 overflow-hidden rounded-full bg-(--look-fill-hover)">
                      <span
                        className={cn(
                          "block h-full rounded-full",
                          isWinner ? "bg-foreground" : "bg-(--look-quiet)"
                        )}
                        style={{ width: `${(weighted / most) * 100}%` }}
                      />
                    </span>
                  </div>
                )
              })}
            </div>
          </LookPanel>
        )
      })}
    </LookScene>
  )
}
