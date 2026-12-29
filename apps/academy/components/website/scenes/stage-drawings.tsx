import { box, line, mesh, outline } from "@/components/website/machine/iso"
import {
  Machine,
  MachineSheet,
  Surfaces,
} from "@/components/website/machine/machine"

// One project at each of its seven phases, all on the same sheet: the sizes it must keep,
// then the idea, the layout, the stresses, the parts, the machine and the book.

const SHEET = [-86, -124, 200, 236] as const

function Limits() {
  const [l, w, h] = [120, 80, 115]

  return (
    <>
      <path
        className="draw"
        d={outline([
          [0, 0, 0],
          [l, 0, 0],
          [l, w, 0],
          [0, w, 0],
        ])}
      />
      <path
        className="draw draw-dash"
        d={[
          outline(
            [
              [0, 0, 0],
              [0, 0, h],
            ],
            true
          ),
          outline(
            [
              [l, 0, 0],
              [l, 0, h],
            ],
            true
          ),
          outline(
            [
              [0, w, 0],
              [0, w, h],
            ],
            true
          ),
          outline([
            [0, 0, h],
            [l, 0, h],
            [l, w, h],
            [0, w, h],
          ]),
          outline(
            [
              [l, w, 0],
              [l, w, h],
            ],
            true
          ),
        ].join("")}
      />
      {/* The brief lies on the floor of the room it gives. */}
      <Surfaces surfaces={box([30, 16, 0], [58, 44, 2])} />
      <path
        className="draw"
        d={[24, 31, 38, 45, 52]
          .map((y, index) =>
            outline(
              [
                [37, y, 2],
                [index === 4 ? 60 : 81, y, 2],
              ],
              true
            )
          )
          .join("")}
      />
    </>
  )
}

// The drums alone, let down to the floor that the other drawings stand on.
const Idea = () => (
  <g transform="translate(0 36)">
    <path
      className="draw draw-dash"
      d={outline([
        [0, 0, 50],
        [120, 0, 50],
        [120, 80, 50],
        [0, 80, 50],
      ])}
    />
    <Machine only={["chute", "peeler", "grater", "hopper"]} />
  </g>
)

const Layout = () => (
  <g className="machine-lines">
    <Machine />
    <path
      className="draw draw-dash"
      d={[
        line([38, -18, 73], [38, 104, 73]).d,
        line([90, -18, 66], [90, 104, 66]).d,
      ].join("")}
    />
  </g>
)

function Stress() {
  const top = 52.5

  return (
    <>
      <Machine only={["frame", "motor", "deck"]} />
      <path
        className="draw"
        d={outline([
          [0, 0, top],
          [120, 0, top],
          [120, 80, top],
          [0, 80, top],
        ])}
        style={{ fill: "url(#stage-heat)" }}
      />
      <path
        className="draw"
        opacity="0.6"
        d={[
          mesh(
            [
              [0, 0, top],
              [120, 0, top],
              [120, 80, top],
              [0, 80, top],
            ],
            18,
            12
          ),
          mesh(
            [
              [0, 80, 50],
              [120, 80, 50],
              [120, 80, top],
              [0, 80, top],
            ],
            18,
            1
          ),
        ].join("")}
      />
      <Machine only={["peeler", "grater"]} />
      <defs>
        <radialGradient id="stage-heat" cx="0.5" cy="0.6" r="0.7">
          <stop offset="0" stopColor="var(--look-mark)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--look-mark)" stopOpacity="0" />
        </radialGradient>
      </defs>
    </>
  )
}

const PartsApart = () => (
  <g transform="translate(4 4) scale(.72)">
    <path className="draw draw-dash" d="M-4 -160V120M52 -70V96M-69 -20V90" />
    <Machine
      moves={{
        frame: [0, 34],
        motor: [0, 34],
        grater: [22, -18],
        discharge: [48, 12],
        chute: [6, -24],
        peeler: [-4, -30],
        hopper: [-4, -62],
        stop: [-16, -30],
        drive: [-40, 22],
      }}
    />
  </g>
)

function Book() {
  const [x, y, w, d] = [14, 6, 66, 92]
  const paper = [5, 8, 11, 14, 17, 20]

  return (
    <g transform="translate(8 -22) scale(1.3)">
      <Surfaces surfaces={box([x, y, 0], [w, d, 3])} />
      <Surfaces surfaces={box([x, y, 3], [w - 3, d - 3, 20])} />
      <path
        className="draw"
        opacity="0.55"
        d={paper
          .map((z) =>
            outline(
              [
                [x, y + d - 3, z],
                [x + w - 3, y + d - 3, z],
                [x + w - 3, y, z],
              ],
              true
            )
          )
          .join("")}
      />
      <Surfaces surfaces={box([x, y, 23], [w, d, 3])} />
      <path
        className="draw"
        d={[
          outline(
            [
              [x + 10, y + 8, 26],
              [x + 10, y + d - 10, 26],
            ],
            true
          ),
          outline(
            [
              [x + 20, y + 24, 26],
              [x + 20, y + d - 10, 26],
            ],
            true
          ),
          outline(
            [
              [x + 27, y + 46, 26],
              [x + 27, y + d - 10, 26],
            ],
            true
          ),
        ].join("")}
      />
      <path
        className="draw draw-light"
        d={outline(
          [
            [x + 52, y + 60, 26],
            [x + 52, y + d - 10, 26],
          ],
          true
        )}
      />
    </g>
  )
}

const drawings = [Limits, Idea, Layout, Stress, PartsApart, Machine, Book]

export function StageDrawing({
  stage,
  className,
}: {
  // The first phase is 0.
  stage: number
  className?: string
}) {
  const Drawing = drawings[stage]!

  return (
    <MachineSheet box={SHEET} className={className}>
      <Drawing />
    </MachineSheet>
  )
}
