// Draws solids in isometric projection, as an engineering drawing does: x runs down to the
// right, y down to the left and z up. Lengths are in centimetres. Everything is worked out
// on the server into the outlines of an SVG.

export type Point = readonly [x: number, y: number, z: number]

// The way a face looks: up, to the left or to the right. A round body has the tone "round".
export type Tone = "top" | "left" | "right" | "round" | "inside"

export type Surface = {
  d: string
  tone?: Tone
  // A line alone, with nothing filled.
  isLine?: boolean
}

type Flat = readonly [number, number]

const COS = Math.cos(Math.PI / 6)

export const flat = ([x, y, z]: Point): Flat => [(x - y) * COS, (x + y) / 2 - z]

const round = (value: number) => Math.round(value * 10) / 10

const at = (point: Point) => {
  const [x, y] = flat(point)

  return `${round(x)} ${round(y)}`
}

export const outline = (points: readonly Point[], isOpen = false) =>
  `M${points.map(at).join("L")}${isOpen ? "" : "Z"}`

export const line = (...points: Point[]): Surface => ({
  d: outline(points, true),
  isLine: true,
})

const minus = (a: Point, b: Point): Point => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
]

function toneOf([a, b, c]: readonly Point[]): Tone | undefined {
  const [ux, uy, uz] = minus(b!, a!)
  const [vx, vy, vz] = minus(c!, a!)
  const x = uy * vz - uz * vy
  const y = uz * vx - ux * vz
  const z = ux * vy - uy * vx

  // It looks away from whoever looks at the drawing.
  if (x + y + z <= 1e-6) {
    return undefined
  }

  if (z >= x && z >= y) {
    return "top"
  }

  return y >= x ? "left" : "right"
}

// The faces of a solid that can be seen. The points of each run anticlockwise, seen from
// outside.
export const solid = (faces: readonly (readonly Point[])[]): Surface[] =>
  faces.flatMap((face) => {
    const tone = toneOf(face)

    return tone ? [{ d: outline(face), tone }] : []
  })

// A solid between a rectangle at its foot and one at its head.
type Rectangle = readonly [x0: number, y0: number, x1: number, y1: number]

const cornersOf = ([x0, y0, x1, y1]: Rectangle, z: number): Point[] => [
  [x0, y0, z],
  [x1, y0, z],
  [x1, y1, z],
  [x0, y1, z],
]

export function between(
  foot: Rectangle,
  z0: number,
  head: Rectangle,
  z1: number
): Surface[] {
  const low = cornersOf(foot, z0)
  const high = cornersOf(head, z1)

  return solid([
    high,
    ...low.map((corner, index) => {
      const next = (index + 1) % 4

      return [corner, low[next]!, high[next]!, high[index]!]
    }),
  ])
}

export const box = (
  [x, y, z]: Point,
  [dx, dy, dz]: readonly [number, number, number]
): Surface[] => {
  const base: Rectangle = [x, y, x + dx, y + dy]

  return between(base, z, base, z + dz)
}

// The shape of a side in x and z, drawn out along y. The points of the side run clockwise
// with x to the right and z up, so that they run anticlockwise seen from the front.
export function drawnOut(
  side: readonly (readonly [x: number, z: number])[],
  y0: number,
  y1: number
): Surface[] {
  const back = side.map(([x, z]): Point => [x, y0, z])
  const front = side.map(([x, z]): Point => [x, y1, z])

  return solid([
    ...side.map((_, index) => {
      const next = (index + 1) % side.length

      return [back[index]!, back[next]!, front[next]!, front[index]!]
    }),
    front,
  ])
}

export type Axis = "x" | "y" | "z"

// The two directions a circle across an axis lies in.
const across: Record<Axis, readonly [Point, Point]> = {
  x: [
    [0, 1, 0],
    [0, 0, 1],
  ],
  y: [
    [1, 0, 0],
    [0, 0, 1],
  ],
  z: [
    [1, 0, 0],
    [0, 1, 0],
  ],
}

const along: Record<Axis, Point> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }

const move = (from: Point, ...steps: (readonly [Point, number])[]): Point =>
  steps.reduce<Point>(
    ([x, y, z], [[dx, dy, dz], far]) => [
      x + dx * far,
      y + dy * far,
      z + dz * far,
    ],
    from
  )

// Part of a circle, as the curves of an SVG path without its start.
function arc(
  axis: Axis,
  centre: Point,
  radius: number,
  from: number,
  to: number
) {
  const [u, v] = across[axis]
  const steps = Math.max(1, Math.ceil(Math.abs(to - from) / (Math.PI / 2)))
  const step = (to - from) / steps
  const reach = (4 / 3) * Math.tan(step / 4) * radius

  const on = (angle: number, bent = 0) =>
    move(
      centre,
      [u, radius * Math.cos(angle) - bent * Math.sin(angle)],
      [v, radius * Math.sin(angle) + bent * Math.cos(angle)]
    )

  const curves = Array.from({ length: steps }, (_, index) => {
    const start = from + index * step

    return `C${at(on(start, reach))} ${at(on(start + step, -reach))} ${at(on(start + step))}`
  })

  return { start: on(from), curves: curves.join("") }
}

export function circle(axis: Axis, centre: Point, radius: number): string {
  const { start, curves } = arc(axis, centre, radius, 0, 2 * Math.PI)

  return `M${at(start)}${curves}Z`
}

const capTone: Record<Axis, Tone> = { x: "right", y: "left", z: "top" }

// A round body from `centre` along its axis, with the end that can be seen.
export function cylinder(
  axis: Axis,
  centre: Point,
  radius: number,
  length: number
): Surface[] {
  const [u, v] = across[axis]
  const [ux, uy] = flat(u)
  const [vx, vy] = flat(v)
  const [ax, ay] = flat(along[axis])

  // Where the edge of the body leaves the circle: there the circle runs along the axis.
  const leaves = Math.atan2(vx * ay - vy * ax, ux * ay - uy * ax)
  const end = move(centre, [along[axis], length])

  const middle = leaves + Math.PI / 2

  const [mx, my] = [
    ux * Math.cos(middle) + vx * Math.sin(middle),
    uy * Math.cos(middle) + vy * Math.sin(middle),
  ]

  const isFar = mx * ax + my * ay < 0
  const first = isFar ? leaves : leaves + Math.PI

  const back = arc(axis, centre, radius, first, first + Math.PI)
  const front = arc(axis, end, radius, first + Math.PI, first)

  return [
    {
      d: `M${at(back.start)}${back.curves}L${at(front.start)}${front.curves}Z`,
      tone: "round",
    },
    { d: circle(axis, end, radius), tone: capTone[axis] },
  ]
}

// Lines that cut a face with four corners into small cells, as a simulation does.
export function mesh(
  [a, b, c, d]: readonly [Point, Point, Point, Point],
  columns: number,
  rows: number
): string {
  const mix = (from: Point, to: Point, part: number): Point => [
    from[0] + (to[0] - from[0]) * part,
    from[1] + (to[1] - from[1]) * part,
    from[2] + (to[2] - from[2]) * part,
  ]

  const cuts = (count: number) =>
    Array.from({ length: count - 1 }, (_, index) => (index + 1) / count)

  return [
    ...cuts(columns).map((part) =>
      outline([mix(a, b, part), mix(d, c, part)], true)
    ),
    ...cuts(rows).map((part) =>
      outline([mix(a, d, part), mix(b, c, part)], true)
    ),
  ].join("")
}
