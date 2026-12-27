"use client"

import { useId, useLayoutEffect, useRef, useState } from "react"

import {
  legendOf,
  type ChartDrawing,
  type ChartKey,
} from "@imhogen/engine/fields/chart"
import {
  chartPictures,
  chartTable,
  roughWidth,
  type ChartLayout,
} from "@imhogen/engine/fields/chart-layout"
import { EmptyState } from "@imhogen/ui/components/empty-state"

// The same height on a phone and on a wide screen.
const HEIGHT = 300

const TEXT = 12

// Until its box is measured.
const WIDTH = 640

const inks = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)"]

const RED = "var(--destructive)"

const inkOf = ({ series, isWrong }: { series: number; isWrong: boolean }) =>
  isWrong ? RED : inks[series]

const DASHES = "6 4"

function Mark({ entry }: { entry: ChartKey }) {
  const ink = entry.mark === "series" ? inks[entry.index] : "var(--foreground)"

  return (
    <svg width={20} height={12} className="shrink-0">
      {entry.mark === "wrong" ? (
        <rect x={4} width={12} height={12} fill={RED} />
      ) : entry.mark === "limit" ? (
        <path
          d="M0 6H20"
          stroke={ink}
          strokeWidth={2}
          strokeDasharray={DASHES}
        />
      ) : entry.mark === "series" && entry.as === "line" ? (
        <>
          <path d="M0 6H20" stroke={ink} strokeWidth={2} />
          <circle cx={10} cy={6} r={4} fill={ink} />
        </>
      ) : (
        <rect x={4} width={12} height={12} fill={ink} />
      )}
    </svg>
  )
}

function Picture({ picture }: { picture: ChartLayout }) {
  const { width, height, steps, unit, bars, lines, dots, limits } = picture
  const id = useId()
  const values = `${id}values`
  const all = `${id}all`

  const places = picture.values.map(({ place }, index) => (
    <rect key={index} {...place} fill="black" />
  ))

  return (
    <svg
      aria-hidden
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fontSize={picture.text}
      className="block max-w-none tabular-nums"
    >
      {/* What is behind a value or a limit is cut out, not painted over, so the
          sheet shows through in either theme. */}
      <mask
        id={values}
        maskUnits="userSpaceOnUse"
        x={0}
        y={0}
        width={width}
        height={height}
      >
        <rect width={width} height={height} fill="white" />
        {places}
      </mask>
      <mask
        id={all}
        maskUnits="userSpaceOnUse"
        x={0}
        y={0}
        width={width}
        height={height}
      >
        <rect width={width} height={height} fill="white" />
        {places}
        {limits.map(({ x1, x2, y }) => (
          <rect
            key={x1}
            x={x1}
            y={y - 2.5}
            width={x2 - x1}
            height={5}
            fill="black"
          />
        ))}
      </mask>
      <g mask={`url(#${all})`}>
        {steps.map(({ x1, x2, y, isZero, text }) => (
          <path
            key={text}
            d={`M${x1} ${y}H${x2}`}
            stroke={isZero ? "var(--muted-foreground)" : "var(--rule)"}
          />
        ))}
        {bars.map((bar, index) => (
          <rect
            key={index}
            x={bar.x}
            y={bar.y}
            width={bar.width}
            height={bar.height}
            fill={inkOf(bar)}
          />
        ))}
      </g>
      <g mask={`url(#${values})`} fill="none" strokeWidth={2}>
        {limits.map(({ x1, x2, y }) => (
          <path
            key={x1}
            d={`M${x1} ${y}H${x2}`}
            stroke="var(--foreground)"
            strokeDasharray={DASHES}
          />
        ))}
        {lines.map(({ series, path }) => (
          <path key={series} d={path} stroke={inks[series]} />
        ))}
      </g>
      {steps.map((step) => (
        <text
          key={step.text}
          x={step.textX}
          y={step.textY}
          textAnchor="end"
          fill="var(--muted-foreground)"
        >
          {step.text}
        </text>
      ))}
      {unit && (
        <text x={unit.x} y={unit.y} fill="var(--muted-foreground)">
          {unit.text}
        </text>
      )}
      {dots.map((dot, index) => (
        <circle
          key={index}
          cx={dot.x}
          cy={dot.y}
          r={picture.dot}
          fill={inkOf(dot)}
        />
      ))}
      {picture.values.map(({ text, x, y, isWrong }, index) => (
        <text
          key={index}
          x={x}
          y={y}
          textAnchor="middle"
          fill={isWrong ? RED : "var(--text-body)"}
          fontWeight={isWrong ? 700 : 400}
        >
          {text}
        </text>
      ))}
      {picture.names.map(({ text, x, y }, index) => (
        <text
          key={index}
          x={x}
          y={y}
          textAnchor="middle"
          fill="var(--text-body)"
        >
          {text}
        </text>
      ))}
      {picture.limitName.map(({ text, x, y }) => (
        <text key={y} x={x} y={y} fill="var(--foreground)">
          {text}
        </text>
      ))}
    </svg>
  )
}

// A chart the app draws from a table as people type. Its box scrolls sideways once
// the points have no width left that can be read, and only then takes the keyboard.
// A screen reader gets the label and the numbers as a table.
export function ChartDiagram({
  drawing,
  label,
}: {
  drawing: ChartDrawing
  label: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(WIDTH)
  const isEmpty = drawing.points.length === 0

  useLayoutEffect(() => {
    const element = box.current

    if (!element) {
      return
    }

    const measure = () => {
      if (element.clientWidth > 0) {
        setWidth(element.clientWidth)
      }
    }

    measure()

    const watcher = new ResizeObserver(measure)

    watcher.observe(element)

    return () => watcher.disconnect()
  }, [isEmpty])

  const legend = legendOf(drawing)
  const { head, rows } = chartTable(drawing)

  const [picture] = chartPictures(
    drawing,
    { width, height: HEIGHT, text: TEXT, textWidth: roughWidth },
    { scrolls: true }
  )

  if (!picture) {
    return (
      <figure aria-label={label} className="m-0 w-full">
        <EmptyState size="inline" title="No numbers to draw yet" />
      </figure>
    )
  }

  // A pixel of rounding is no reason to scroll.
  const isWider = picture.width > width + 1

  return (
    <figure aria-label={label} className="relative m-0 w-full min-w-0">
      {legend.length > 0 && (
        <div
          aria-hidden
          className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs"
          data-slot="chart-legend"
        >
          {legend.map((entry) => (
            <span
              key={`${entry.mark} ${entry.label}`}
              className={
                entry.mark === "wrong"
                  ? "flex items-center gap-1.5 font-semibold text-destructive"
                  : "flex items-center gap-1.5"
              }
            >
              <Mark entry={entry} />
              {entry.label}
            </span>
          ))}
        </div>
      )}
      <div
        ref={box}
        data-slot="chart-box"
        className="table-scroll overflow-x-auto overflow-y-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        {...(isWider && {
          tabIndex: 0,
          role: "region",
          "aria-label": `${label}, chart`,
        })}
      >
        <Picture picture={picture} />
      </div>
      <div className="sr-only">
        <table>
          <thead>
            <tr>
              {head.map((each, index) => (
                <th key={index} scope="col">
                  {each}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, ...cells], index) => (
              <tr key={index}>
                <th scope="row">{name}</th>
                {cells.map((cell, at) => (
                  <td key={at}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}
