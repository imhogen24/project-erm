import { LinkSimpleIcon } from "@phosphor-icons/react/ssr"

import { LookScene } from "@/components/look/scene"
import { box, outline } from "@/components/website/machine/iso"
import {
  Machine,
  MachineSheet,
  Surfaces,
} from "@/components/website/machine/machine"
import { MachinePicture } from "@/components/website/machine/machine-picture"
import { DEMO_TRACK } from "@/lib/demo-project"
import { routes } from "@/lib/project-routes"

const [WIDTH, DEPTH] = [70, 96]

const LIFT = 17

const PHASES = routes[DEMO_TRACK].phases.slice(0, -1)

// What is on the sheet of each phase: lines of text and, in some, a frame for a drawing.
const written = [
  [30, 38, 46, 54, 62],
  [58, 66, 74],
  [70, 78],
  [58, 66, 74, 82],
  [30, 38, 70, 78],
  [66, 74, 82],
]

const framed = [undefined, [14, 48], [14, 60], [14, 48], [44, 62], [14, 56]]

function Sheet({ index, z }: { index: number; z: number }) {
  const frame = framed[index]

  return (
    <>
      <Surfaces surfaces={box([0, 0, z], [WIDTH, DEPTH, 1.2])} />
      <path
        className="draw"
        opacity="0.6"
        d={[
          outline(
            [
              [12, 14, z + 1.2],
              [40, 14, z + 1.2],
            ],
            true
          ),
          ...written[index]!.map((y, line) =>
            outline(
              [
                [12, y, z + 1.2],
                [line % 3 === 2 ? 44 : 58, y, z + 1.2],
              ],
              true
            )
          ),
          ...(frame
            ? [
                outline([
                  [12, frame[0]! + 6, z + 1.2],
                  [58, frame[0]! + 6, z + 1.2],
                  [58, frame[1]!, z + 1.2],
                  [12, frame[1]!, z + 1.2],
                ]),
              ]
            : []),
        ].join("")}
      />
    </>
  )
}

// Where a project leads: the approved work of every phase, put together between two
// covers. The sample has no thesis yet, so the cover has no name on it. It stands over the
// button at the sheet's foot, and beside it only where the sheet is wide enough.
export const ThesisScene = () => (
  <LookScene className="thesis-scene absolute -right-24 bottom-22 w-[25rem] sm:right-8 xl:right-0 xl:bottom-6 xl:w-[34rem]">
    <MachineSheet box={[-88, -124, 240, 212]} className="w-full">
      <Surfaces surfaces={box([-3, -3, -3], [WIDTH + 6, DEPTH + 6, 3])} />
      {PHASES.map(({ number, name }, index) => {
        // The first phase is the first sheet under the cover.
        const z = 6 + (PHASES.length - 1 - index) * LIFT

        return { number, name, index, z }
      })
        .toReversed()
        .map(({ number, name, index, z }) => (
          <g key={number}>
            <Sheet index={index} z={z} />
            <path
              className="draw max-sm:hidden"
              opacity="0.45"
              d={`M${(WIDTH * Math.sqrt(3)) / 2 + 1.5} ${WIDTH / 2 - z - 0.6}H70`}
            />
            <text x="73" y={WIDTH / 2 - z + 1.3} className="max-sm:hidden">
              {name}
            </text>
          </g>
        ))}
      <Surfaces
        surfaces={box(
          [-3, -3, 6 + PHASES.length * LIFT],
          [WIDTH + 6, DEPTH + 6, 3]
        )}
      />
      {/* The cover: what is drawn upright here lies on the sheet. */}
      <g transform={`matrix(.866 .5 -.866 .5 0 ${-9 - PHASES.length * LIFT})`}>
        <g
          transform="translate(31 41) scale(.27)"
          className="[--draw-width:0.6px]"
        >
          <Machine />
        </g>
        <path className="draw" strokeWidth="2" d="M8 78H48M8 84H36" />
        <path className="draw draw-light" d="M8 8H20" />
      </g>
    </MachineSheet>
  </LookScene>
)

const Bar = ({ className }: { className: string }) => (
  <span
    className={`block h-2 rounded-full bg-(--look-fill-hover) ${className}`}
  />
)

// A portfolio page with a photo of the machine, without a name for the same reason.
export const PortfolioScene = () => (
  <LookScene className="absolute right-0 bottom-0 left-8 translate-y-6 sm:left-12">
    <div className="flex h-72 flex-col rounded-tl-[0.75rem] border border-(--look-panel-line) bg-(--card) shadow-[0_-1rem_4rem_-1rem_var(--look-shade)]">
      <div className="flex h-10 items-center gap-2 border-b border-(--look-panel-line) px-4">
        <LinkSimpleIcon className="size-4" />
        <Bar className="w-32" />
      </div>
      <div className="flex flex-1 gap-6 p-5">
        <div className="flex w-24 flex-col gap-2.5 pt-2">
          <Bar className="h-3 w-24 bg-foreground/80" />
          <Bar className="w-20" />
          <Bar className="w-22" />
          <Bar className="w-14" />
        </div>
        <div className="-mr-10 min-w-0 flex-1">
          <MachinePicture name="opening" sizes="16rem" />
        </div>
      </div>
    </div>
  </LookScene>
)
