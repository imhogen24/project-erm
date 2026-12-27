import {
  exactText,
  valueText,
  type ChartDrawing,
  type ChartPoint,
} from "./chart"

// Where each part of a chart stands, for the screen and the PDF alike: the same
// shapes, in pixels or in points. Everything but the chart's own height is measured in
// its text size, so both look the same at their own size.

// How wide a text is, in parts of its size.
export type TextWidth = (text: string, bold: boolean) => number

export type ChartRoom = {
  width: number
  height: number
  // The size of all text in it.
  text: number
  textWidth: TextWidth
}

type Line = { x1: number; x2: number; y: number }

type Words = { text: string; x: number; y: number }

export type ChartLayout = {
  width: number
  height: number
  text: number
  // The steps of the axis, each a line across and its number at the left.
  steps: (Line & {
    text: string
    textX: number
    textY: number
    isZero: boolean
  })[]
  unit?: Words
  bars: {
    x: number
    y: number
    width: number
    height: number
    series: number
    isWrong: boolean
  }[]
  // One path for each series drawn as a line, broken where a number is missing.
  lines: { series: number; path: string }[]
  dots: { x: number; y: number; series: number; isWrong: boolean }[]
  dot: number
  limits: Line[]
  // Beside the end of the limit, one line under another.
  limitName: Words[]
  // Empty when not all have room. Each stands in the middle of its place, which is
  // clear of what is behind it.
  values: (Words & {
    isWrong: boolean
    place: { x: number; y: number; width: number; height: number }
  })[]
  names: Words[]
}

const LINE = 1.3

const WIDE = /[\p{Lu}mwMW@%—]/u

const NARROW = /[\s.,:;'|!iljtfrI()[\]-]/u

// How wide a text is about, where it cannot be measured: rather too wide than too
// narrow.
export const roughWidth: TextWidth = (text, bold) =>
  [...text].reduce((total, sign) => {
    const wide = NARROW.test(sign)
      ? 0.38
      : WIDE.test(sign)
        ? 0.8
        : sign <= "\u024f"
          ? 0.62
          : 0.8

    return total + wide
  }, 0) * (bold ? 1.06 : 1)

// A text in at most so many lines of this width, in parts of its size, and then cut
// with "…".
export function wrapped(
  text: string,
  most: number,
  lines: number,
  textWidth: TextWidth
): string[] {
  const fits = (part: string) => textWidth(part, false) <= most
  const made: string[] = []
  let line = ""

  const words = text.split(/\s+/).filter((word) => word !== "")

  for (const word of words) {
    const longer = line === "" ? word : `${line} ${word}`

    if (fits(longer)) {
      line = longer

      continue
    }

    if (line !== "") {
      made.push(line)
      line = ""
    }

    // A word wider than the line goes on over the next one.
    for (const sign of word) {
      if (line !== "" && !fits(line + sign)) {
        made.push(line)
        line = ""
      }

      line += sign
    }

    // Nothing after this is shown.
    if (made.length > lines) {
      break
    }
  }

  if (line !== "") {
    made.push(line)
  }

  if (made.length <= lines) {
    return made
  }

  const last = [...made[lines - 1]!]

  while (last.length > 0 && !fits(`${last.join("").trimEnd()}…`)) {
    last.pop()
  }

  return [...made.slice(0, lines - 1), `${last.join("").trimEnd()}…`]
}

const LEAST_PLACE = 4

const MOST_PLACE = 8

const NAME_GAP = 0.6

const NAME_LINES = 2

// The least width of a point's place: enough for its name in two lines, up to a width
// where a longer one is cut.
function leastPlace(
  { points, series }: ChartDrawing,
  textWidth: TextWidth
): number {
  const bars = series.filter(({ as }) => as === "bars").length
  let place = Math.max(LEAST_PLACE, bars * 1.6)

  for (const { name } of points) {
    const longest = Math.max(
      ...name.split(/\s+/).map((word) => textWidth(word, false))
    )

    while (
      place < MOST_PLACE &&
      (longest > place - NAME_GAP ||
        wrapped(name, place - NAME_GAP, name.length + 1, textWidth).length >
          NAME_LINES)
    ) {
      place += 0.5
    }
  }

  return place
}

// `isTight` when a value has no room.
type Drawn = { picture: ChartLayout; isTight: boolean }

type Frame = {
  room: ChartRoom
  left: number
  right: number
  top: number
  bottom: number
  place: number
  limitName: string[]
}

const two = (value: number) => Math.round(value * 100) / 100

// The lines beside the limit's end: its name in two at most, then its number, on the
// last one where it fits.
function limitLines({ limit }: ChartDrawing, textWidth: TextWidth): string[] {
  if (!limit) {
    return []
  }

  const most = 7
  const lines = wrapped(limit.name, most, 2, textWidth)

  if (limit.number === undefined) {
    return lines
  }

  const number = exactText(limit.number)
  const together = `${lines.at(-1)} ${number}`

  return textWidth(together, false) <= most
    ? [...lines.slice(0, -1), together]
    : [...lines, number]
}

function drawn(
  chart: ChartDrawing,
  points: readonly ChartPoint[],
  { room, left, top, bottom, place, limitName }: Frame
): Drawn {
  const { text, textWidth, height } = room
  const { axis, series } = chart
  const end = left + points.length * place

  const at = (value: number) =>
    two(
      bottom -
        ((value - axis.bottom) / (axis.top - axis.bottom)) * (bottom - top)
    )

  const middle = (index: number) => left + (index + 0.5) * place

  const barred = series.flatMap(({ as }, index) =>
    as === "bars" ? [index] : []
  )

  const pitch =
    Math.min(place * 0.86, barred.length * 4.5 * text) /
    Math.max(1, barred.length)

  const gap = barred.length > 1 ? pitch * 0.08 : pitch * 0.12
  const least = text * 0.15
  const bars: ChartLayout["bars"] = []
  const dots: ChartLayout["dots"] = []
  const values: ChartLayout["values"] = []
  let isTight = false

  const say = (
    { value, isWrong }: { value: number; isWrong: boolean },
    x: number,
    from: number,
    isUnder: boolean,
    most: number
  ) => {
    const said = valueText(value)
    const width = (textWidth(said, isWrong) + 0.3) * text
    const tall = text * 1.2
    const y = isUnder ? from + text * 0.25 : from - tall - text * 0.25

    if (width > most) {
      isTight = true
    }

    values.push({
      text: said,
      x: two(x),
      y: two(y + text * 0.95),
      isWrong,
      place: {
        x: two(x - width / 2),
        y: two(y),
        width: two(width),
        height: two(tall),
      },
    })
  }

  points.forEach((point, index) => {
    const own = values.length

    barred.forEach((which, order) => {
      const value = point.values[which]

      if (!value) {
        return
      }

      const x = middle(index) + (order - (barred.length - 1) / 2) * pitch
      const zero = at(0)
      const tip = at(value.value)
      const tall = Math.max(least, Math.abs(zero - tip))
      const isUnder = value.value < 0

      bars.push({
        x: two(x - pitch / 2 + gap),
        y: two(isUnder ? zero : zero - tall),
        width: two(pitch - 2 * gap),
        height: two(tall),
        series: which,
        isWrong: value.isWrong,
      })
      say(
        value,
        x,
        isUnder ? zero + tall : zero - tall,
        isUnder,
        barred.length > 1 ? pitch : place
      )
    })

    series.forEach(({ as }, which) => {
      const value = point.values[which]

      if (as !== "line" || !value) {
        return
      }

      const x = middle(index)
      const y = at(value.value)

      // Away from the line that comes in and goes out.
      const beside = [points[index - 1], points[index + 1]].flatMap(
        (each) => each?.values[which]?.value ?? []
      )

      const isValley =
        beside.length > 0 &&
        beside.reduce((total, each) => total + each, 0) / beside.length >
          value.value

      const radius = text * 0.35

      dots.push({ x: two(x), y, series: which, isWrong: value.isWrong })
      say(value, x, isValley ? y + radius : y - radius, isValley, place)
    })

    // The values of one point may only meet each other, as each has its own place.
    const mine = values.slice(own).map((each) => each.place)

    if (
      mine.some((one, first) =>
        mine
          .slice(first + 1)
          .some(
            (other) =>
              one.x < other.x + other.width &&
              other.x < one.x + one.width &&
              one.y < other.y + other.height &&
              other.y < one.y + one.height
          )
      )
    ) {
      isTight = true
    }
  })

  const lines = series.flatMap(({ as }, which) => {
    if (as !== "line") {
      return []
    }

    let isOn = false

    const path = points
      .flatMap((point, index) => {
        const value = point.values[which]
        const step = isOn ? "L" : "M"

        isOn = value !== undefined

        return value ? [`${step}${two(middle(index))} ${at(value.value)}`] : []
      })
      .join(" ")

    return path === "" ? [] : [{ series: which, path }]
  })

  // Neighbours with the same limit share one straight line.
  const limits: Line[] = []
  let before: number | undefined

  points.forEach(({ limit }, index) => {
    if (limit !== undefined) {
      const x2 = two(left + (index + 1) * place)
      const last = limits.at(-1)

      if (last && before === limit) {
        last.x2 = x2
      } else {
        limits.push({ x1: two(left + index * place), x2, y: at(limit) })
      }
    }

    before = limit
  })

  const limitAt = limits.at(-1)
  const limitTall = limitName.length * LINE * text

  const limitTop = limitAt
    ? Math.min(
        Math.max(limitAt.y - limitTall / 2, 0),
        bottom - limitTall + text * 0.4
      )
    : 0

  const picture: ChartLayout = {
    width: two(room.width),
    height,
    text,
    steps: axis.ticks.map((tick) => ({
      x1: two(left),
      x2: two(end),
      y: at(tick),
      text: exactText(tick),
      textX: two(left - text * 0.6),
      textY: two(at(tick) + text * 0.35),
      isZero: tick === 0,
    })),
    ...(chart.unit !== undefined && {
      unit: { text: chart.unit, x: 0, y: text },
    }),
    bars,
    lines,
    dots,
    dot: two(text * 0.35),
    limits,
    limitName: limitAt
      ? limitName.map((said, index) => ({
          text: said,
          x: two(end + text * 0.5),
          y: two(limitTop + (index * LINE + 1) * text),
        }))
      : [],
    values,
    names: points.flatMap(({ name }, index) =>
      wrapped(name, place / text - NAME_GAP, NAME_LINES, textWidth).map(
        (said, line) => ({
          text: said,
          x: two(middle(index)),
          y: two(
            height -
              (NAME_LINES * LINE + 0.1) * text +
              (line * LINE + 0.9) * text
          ),
        })
      )
    ),
  }

  return { picture, isTight }
}

// The pictures of a chart. On paper it goes on in a further one once its points have no
// width left that can be read. On a screen, where it `scrolls`, it is one that may be
// wider than its room.
export function chartPictures(
  chart: ChartDrawing,
  room: ChartRoom,
  { scrolls }: { scrolls: boolean }
): ChartLayout[] {
  const { points, axis, series } = chart
  const { text, textWidth, height } = room

  if (points.length === 0) {
    return []
  }

  const limitName = limitLines(chart, textWidth)

  const widest = (texts: string[]) =>
    Math.max(0, ...texts.map((each) => textWidth(each, false)))

  const left = (widest(axis.ticks.map(exactText)) + 0.8) * text
  const right = (limitName.length > 0 ? widest(limitName) + 0.7 : 0.6) * text
  const least = leastPlace(chart, textWidth) * text
  const inside = room.width - left - right

  const inOne = scrolls
    ? points.length
    : Math.min(points.length, Math.max(1, Math.floor(inside / least)))

  const place = Math.max(scrolls ? least : 0, inside / inOne)

  // A value stands under a bar below zero, and under a line where it turns up again.
  const isUnder =
    series.some(({ as }) => as === "line") ||
    points.some(({ values }) =>
      values.some((value) => value !== undefined && value.value < 0)
    )

  const frame = {
    room: { ...room, width: left + right + place * inOne },
    left,
    right,
    // Room for a value above the highest bar, and the unit above that.
    top: (chart.unit === undefined ? 1.9 : 3.2) * text,
    bottom:
      height - (NAME_LINES * LINE + 0.5) * text - (isUnder ? 1.6 : 0.2) * text,
    place,
    limitName,
  }

  const pictures = Array.from(
    { length: Math.ceil(points.length / inOne) },
    (_, index) =>
      drawn(chart, points.slice(index * inOne, (index + 1) * inOne), frame)
  )

  const isTight = pictures.some((each) => each.isTight)

  return pictures.map(({ picture }) => ({
    ...picture,
    values: isTight ? [] : picture.values,
  }))
}

export type ChartTable = { head: string[]; rows: string[][] }

// What a person who cannot see the chart is told, as a table: its head, then a row for
// each point.
export function chartTable(chart: ChartDrawing): ChartTable {
  const { nameLabel, series, limit, points } = chart

  return {
    head: [
      nameLabel,
      ...series.map(({ label }) => label),
      ...(limit ? [limit.name, limit.wrong] : []),
    ],
    rows: points.map(({ name, values, limit: allowed }) => {
      const wrong = series.flatMap(({ label }, index) =>
        values[index]?.isWrong ? [label] : []
      )

      const isJudged =
        allowed !== undefined && values.some((value) => value !== undefined)

      return [
        name,
        ...values.map((value) => (value ? exactText(value.value) : "-")),
        ...(limit
          ? [
              allowed === undefined ? "-" : exactText(allowed),
              !isJudged
                ? "-"
                : wrong.length === 0
                  ? "No"
                  : series.length === 1
                    ? "Yes"
                    : wrong.join(", "),
            ]
          : []),
      ]
    }),
  }
}
