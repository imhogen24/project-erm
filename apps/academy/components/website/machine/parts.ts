import {
  between,
  box,
  circle,
  cylinder,
  drawnOut,
  outline,
  type Point,
  type Surface,
} from "./iso"

export type PartName =
  | "frame"
  | "motor"
  | "deck"
  | "peeler"
  | "chute"
  | "grater"
  | "discharge"
  | "drive"
  | "stop"
  | "hopper"

export type Part = { name: PartName; surfaces: Surface[] }

const LENGTH = 120

const WIDTH = 80

const DECK = 50

const TUBE = 4

const PEELER = { x: 38, z: 73, radius: 18 } as const

const GRATER = { x: 90, z: 66, radius: 13 } as const

const MOTOR = { x: 58, z: 25, radius: 9 } as const

// Bolts on a round end plate.
const bolts = (
  { x, z }: { x: number; z: number },
  y: number,
  radius: number,
  count: number,
  size = 0.9
): Surface => ({
  d: Array.from({ length: count }, (_, index) => {
    const angle = ((index + 0.5) * 2 * Math.PI) / count

    return circle(
      "y",
      [x + radius * Math.cos(angle), y, z + radius * Math.sin(angle)],
      size
    )
  }).join(""),
  isLine: true,
})

const ring = (
  { x, z }: { x: number; z: number },
  y: number,
  radius: number
): Surface => ({ d: circle("y", [x, y, z], radius), isLine: true })

const leg = (x: number, y: number) => [
  ...cylinder("z", [x + TUBE / 2, y + TUBE / 2, 0], 3, 1.5),
  ...box([x, y, 1.5], [TUBE, TUBE, DECK - 1.5]),
]

function frame(): Surface[] {
  const right = LENGTH - TUBE
  const front = WIDTH - TUBE

  return [
    ...leg(0, 0),
    ...box([TUBE, 0, 10], [right - TUBE, TUBE, TUBE]),
    ...box([0, TUBE, 10], [TUBE, front - TUBE, TUBE]),
    ...leg(right, 0),
    ...leg(0, front),
  ]
}

// What stands before the motor.
function frameFront(): Surface[] {
  const right = LENGTH - TUBE
  const front = WIDTH - TUBE

  return [
    ...box([right, TUBE, 10], [TUBE, front - TUBE, TUBE]),
    ...box([TUBE, front, 10], [right - TUBE, TUBE, TUBE]),
    ...leg(right, front),
  ]
}

function motor(): Surface[] {
  const { x, z, radius } = MOTOR

  const fins = [30, 35, 40, 45, 50].flatMap((y) => {
    const [, end] = cylinder("y", [x, 26, z], radius, y - 26)

    return end ? [{ ...end, isLine: true }] : []
  })

  return [
    ...box([x - 12, 20, 13], [24, 42, 2.5]),
    ...cylinder("y", [x, 24, z], radius, 34),
    ...fins,
    ...cylinder("y", [x, 58, z], radius, 2),
    ring(MOTOR, 60, 5.5),
    ...cylinder("y", [x, 60, z], 1.6, 18),
  ]
}

const deck = () => box([0, 0, DECK], [LENGTH, WIDTH, 2.5])

function peeler(): Surface[] {
  const { x, z, radius } = PEELER

  return [
    ...between([18, 14, 58, 66], 52.5, [23, 14, 53, 66], 62),
    ...cylinder("y", [x, 12, z], radius, 3),
    ...cylinder("y", [x, 15, z], radius - 1.5, 48),
    ...cylinder("y", [x, 63, z], radius, 3),
    ring(PEELER, 66, radius - 4.5),
    bolts(PEELER, 66, radius - 2.2, 12),
    ...cylinder("y", [x, 66, z], 4.6, 4),
    ...cylinder("y", [x, 70, z], 1.6, 10),
  ]
}

const chute = () =>
  drawnOut(
    [
      [50, 84],
      [82, 77],
      [82, 64],
      [50, 64],
    ],
    22,
    54
  )

function grater(): Surface[] {
  const { x, z, radius } = GRATER

  return [
    ...between([76, 16, 104, 64], 52.5, [80, 16, 100, 64], 58),
    ...cylinder("y", [x, 14, z], radius, 2.5),
    ...cylinder("y", [x, 16.5, z], radius - 1.2, 45),
    ...cylinder("y", [x, 61.5, z], radius, 2.5),
    ring(GRATER, 64, radius - 4),
    bolts(GRATER, 64, radius - 2, 8, 0.8),
    ...cylinder("y", [x, 64, z], 3.6, 4),
    ...cylinder("y", [x, 68, z], 1.6, 12),
  ]
}

const discharge = () =>
  drawnOut(
    [
      [100, 67],
      [120, 49],
      [120, 40],
      [100, 58],
    ],
    24,
    52
  )

type Wheel = { x: number; z: number; radius: number }

const pulley = ({ x, z, radius }: Wheel, y: number): Surface[] => [
  ...cylinder("y", [x, y, z], radius, 3.4),
  ring({ x, z }, y + 3.4, radius - 1.6),
  ring({ x, z }, y + 3.4, radius * 0.42),
  { d: circle("y", [x, y + 3.4, z], 1.5), tone: "inside" },
]

// The two straight runs of a belt around two wheels, on their outside.
function belt(a: Wheel, b: Wheel, y: number): Surface[] {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const far = Math.hypot(dx, dz)
  const turn = Math.atan2(dz, dx)
  const lean = Math.acos((a.radius - b.radius) / far)

  return [turn + lean, turn - lean].map((angle) => {
    const touch = ({ x, z, radius }: Wheel, depth: number): Point => [
      x + radius * Math.cos(angle),
      depth,
      z + radius * Math.sin(angle),
    ]

    return {
      d: outline([
        touch(a, y),
        touch(b, y),
        touch(b, y + 2.4),
        touch(a, y + 2.4),
      ]),
      tone: "round",
    }
  })
}

function drive(): Surface[] {
  const small = { ...MOTOR, radius: 5 }
  const large = { ...PEELER, radius: 11 }
  const middle = { ...GRATER, radius: 7.5 }
  const y = 80

  return [
    ...belt(small, middle, y),
    ...pulley(middle, y),
    ...belt(small, large, y + 0.4),
    ...pulley(large, y),
    ...pulley(small, y),
  ]
}

const stop = (): Surface[] => [
  ...box([4, 70, 52.5], [2.6, 2.6, 26]),
  ...box([1, 67, 78], [9, 8, 13]),
  ...cylinder("y", [5.5, 75, 86], 2.7, 1.2),
]

// The button itself, the one spot of colour on the machine.
export const stopButton = (): Surface[] =>
  cylinder("y", [5.5, 76.2, 86], 1.9, 1.8)

function hopper(): Surface[] {
  const foot = [25, 26, 51, 54] as const
  const head = [15, 15, 61, 65] as const
  const [x0, y0, x1, y1] = head
  const [fx0, fy0, fx1, fy1] = foot
  const top = 115
  const low = 94

  const inside = (points: Point[]): Surface => ({
    d: outline(points),
    tone: "inside",
  })

  return [
    ...between(foot, 86, foot, low),
    ...between(foot, low, head, top - 2.5).slice(1),
    ...box([x0, y0, top - 2.5], [x1 - x0, y1 - y0, 2.5]),
    // The two walls and the throat that can be seen through the opening.
    inside([
      [x0 + 2, y0 + 2, top],
      [x1 - 2, y0 + 2, top],
      [x1 - 2, y1 - 2, top],
      [x0 + 2, y1 - 2, top],
    ]),
    {
      d: outline([
        [x0 + 2, y0 + 2, top],
        [x1 - 2, y0 + 2, top],
        [fx1, fy0, low],
        [fx0, fy0, low],
      ]),
      tone: "right",
    },
    {
      d: outline([
        [x0 + 2, y0 + 2, top],
        [x0 + 2, y1 - 2, top],
        [fx0, fy1, low],
        [fx0, fy0, low],
      ]),
      tone: "left",
    },
  ]
}

// Concept C1 of the sample project, "Modular Dual-Drum Abrasive Peeler + Perforated
// Grater", from the back to the front. Its length is that of DS-014, its loading height
// that of DS-007 and its width the 800 mm of Abena's answer.
export const machineParts = (): Part[] => [
  { name: "frame", surfaces: frame() },
  { name: "motor", surfaces: [...motor(), ...frameFront()] },
  { name: "deck", surfaces: deck() },
  { name: "chute", surfaces: chute() },
  { name: "grater", surfaces: grater() },
  { name: "discharge", surfaces: discharge() },
  { name: "peeler", surfaces: peeler() },
  { name: "hopper", surfaces: hopper() },
  { name: "stop", surfaces: stop() },
  { name: "drive", surfaces: drive() },
]
