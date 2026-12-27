/** @jsxRuntime automatic */
import {
  Circle,
  G,
  Line,
  Path,
  Rect,
  Svg,
  Text,
  View,
} from "@react-pdf/renderer"

import { legendOf, type ChartDrawing, type ChartKey } from "../fields/chart"
import { chartPictures, type ChartLayout } from "../fields/chart-layout"

import {
  chartInks,
  ink,
  line,
  muted,
  spaced,
  toneColours,
  type Paper,
} from "./paper"
import { EMPTY } from "./record-document"

const TEXT = 7.5

// The room a heading needs under it, so it is never on another page than its chart:
// the chart with its legend.
const HEIGHT = 190

export const CHART_ROOM = HEIGHT + 40

const DASHES = "4 2.5"

const inkOf = ({ series, isWrong }: { series: number; isWrong: boolean }) =>
  isWrong ? toneColours.bad : chartInks[series]!

function Mark({ entry }: { entry: ChartKey }) {
  const own =
    entry.mark === "series"
      ? chartInks[entry.index]!
      : entry.mark === "wrong"
        ? toneColours.bad
        : ink

  if (
    entry.mark === "limit" ||
    (entry.mark === "series" && entry.as === "line")
  ) {
    return (
      <Svg width={14} height={8} viewBox="0 0 14 8">
        <Line
          x1={0}
          x2={14}
          y1={4}
          y2={4}
          stroke={own}
          strokeWidth={1.25}
          {...(entry.mark === "limit" && { strokeDasharray: DASHES })}
        />
        {entry.mark === "series" && <Circle cx={7} cy={4} r={2.6} fill={own} />}
      </Svg>
    )
  }

  return (
    <Svg width={8} height={8} viewBox="0 0 8 8">
      <Rect x={0} y={0} width={8} height={8} fill={own} />
    </Svg>
  )
}

function Legend({ paper, entries }: { paper: Paper; entries: ChartKey[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 6 }}>
      {entries.map((entry) => (
        <View
          key={`${entry.mark} ${entry.label}`}
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginRight: 14,
            marginBottom: 2,
            maxWidth: paper.width,
          }}
        >
          <Mark entry={entry} />
          <Text
            style={{
              ...spaced(8),
              marginLeft: 4,
              ...(entry.mark === "wrong" && {
                color: toneColours.bad,
                fontFamily: paper.families.bold,
              }),
            }}
          >
            {paper.fit(
              entry.label,
              paper.width - 30,
              8,
              entry.mark === "wrong"
            )}
          </Text>
        </View>
      ))}
    </View>
  )
}

function Picture({ paper, picture }: { paper: Paper; picture: ChartLayout }) {
  const { width, height, steps, unit, limits } = picture
  const { regular, bold } = paper.families
  const plain = { fontFamily: regular, fontSize: picture.text }

  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {steps.map((step) => (
        <G key={step.text}>
          <Line
            x1={step.x1}
            x2={step.x2}
            y1={step.y}
            y2={step.y}
            stroke={step.isZero ? muted : line}
            strokeWidth={0.75}
          />
          <Text
            x={step.textX}
            y={step.textY}
            textAnchor="end"
            fill={muted}
            style={plain}
          >
            {step.text}
          </Text>
        </G>
      ))}
      {unit && (
        <Text x={unit.x} y={unit.y} fill={muted} style={plain}>
          {unit.text}
        </Text>
      )}
      {picture.bars.map((bar, index) => (
        <Rect
          key={index}
          x={bar.x}
          y={bar.y}
          width={bar.width}
          height={bar.height}
          fill={inkOf(bar)}
        />
      ))}
      {limits.map(({ x1, x2, y }) => (
        <G key={x1}>
          <Line
            x1={x1}
            x2={x2}
            y1={y}
            y2={y}
            stroke="#ffffff"
            strokeWidth={3}
          />
          <Line
            x1={x1}
            x2={x2}
            y1={y}
            y2={y}
            stroke={ink}
            strokeWidth={1.25}
            strokeDasharray={DASHES}
          />
        </G>
      ))}
      {picture.lines.map(({ series, path }) => (
        <Path
          key={series}
          d={path}
          fill="none"
          stroke={chartInks[series]!}
          strokeWidth={1.25}
        />
      ))}
      {picture.dots.map((dot, index) => (
        <Circle
          key={index}
          cx={dot.x}
          cy={dot.y}
          r={picture.dot}
          fill={inkOf(dot)}
        />
      ))}
      {picture.values.map(({ text, x, y, isWrong, place }, index) => (
        <G key={index}>
          <Rect {...place} fill="#ffffff" />
          <Text
            x={x}
            y={y}
            textAnchor="middle"
            fill={isWrong ? toneColours.bad : ink}
            style={isWrong ? { ...plain, fontFamily: bold } : plain}
          >
            {text}
          </Text>
        </G>
      ))}
      {picture.names.map(({ text, x, y }, index) => (
        <Text
          key={index}
          x={x}
          y={y}
          textAnchor="middle"
          fill={ink}
          style={plain}
        >
          {text}
        </Text>
      ))}
      {picture.limitName.map(({ text, x, y }) => (
        <Text key={y} x={x} y={y} fill={ink} style={plain}>
          {text}
        </Text>
      ))}
    </Svg>
  )
}

// A chart as the tool page draws it, as shapes and text. With more points than fit, it
// goes on in a further picture on the same axis, each whole on its page.
export function ChartBlock({
  paper,
  drawing,
}: {
  paper: Paper
  drawing: ChartDrawing
}) {
  const legend = legendOf(drawing)

  const pictures = chartPictures(
    drawing,
    {
      width: paper.width,
      height: HEIGHT,
      text: TEXT,
      textWidth: paper.textWidth,
    },
    { scrolls: false }
  )

  if (pictures.length === 0) {
    return <Text style={paper.styles.text}>{EMPTY}</Text>
  }

  return pictures.map((picture, index) => (
    <View
      key={index}
      wrap={false}
      style={index > 0 ? { marginTop: 10 } : undefined}
    >
      {legend.length > 0 && <Legend paper={paper} entries={legend} />}
      <Picture paper={paper} picture={picture} />
    </View>
  ))
}
