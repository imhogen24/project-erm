import {
  ArrowDownIcon,
  ArrowRightIcon,
  FlagCheckeredIcon,
  PlayIcon,
} from "@phosphor-icons/react"

import { ChartDiagram } from "@imhogen/ui/components/chart-diagram"
import { Badge } from "@imhogen/ui/components/ui/badge"

import {
  type Drawing,
  type OperationsFlowDrawing,
  type TransformationDrawing,
} from "@imhogen/engine/fields/diagrams"
import { cn } from "@imhogen/ui/lib/utils"

const EMPTY = "-"

function Arrow({
  wide,
  className,
}: {
  // Points right once the diagram is wide; on a phone it points down.
  wide?: "right" | "down"
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center text-muted-foreground",
        className
      )}
    >
      <ArrowDownIcon
        className={cn("size-5", wide === "right" && "@3xl:hidden")}
      />
      {wide === "right" && (
        <ArrowRightIcon className="hidden size-5 @3xl:block" />
      )}
    </span>
  )
}

// One box of the diagram: an operator group, or the operands on one side.
// Empty, it is an outline with its heading only. Operands show as tags.
function Entries({
  title,
  entries,
  tags = false,
  className,
}: {
  title: string
  entries: string[]
  tags?: boolean
  className?: string
}) {
  return (
    <div
      data-empty={entries.length === 0 || undefined}
      className={cn("diagram-box", className)}
    >
      <h3 className="diagram-box-title">{title}</h3>
      {entries.length === 0 ? (
        <span className="sr-only">Nothing yet</span>
      ) : tags ? (
        <ul className="flex flex-wrap gap-1.5">
          {entries.map((entry, index) => (
            <li key={index}>
              <Badge
                variant="secondary"
                className="h-auto min-h-[var(--badge-height)] max-w-full [overflow-wrap:anywhere] whitespace-normal"
              >
                {entry}
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="flex flex-col gap-1 text-sm break-words">
          {entries.map((entry, index) => (
            <li key={index}>{entry}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

// A transformation diagram, such as P3a.1's, as one connected flow: the
// five operator groups in a row of equal boxes, each joined by a line to a
// bar that drops into the top of the process box; under it the inputs, the
// process and the outputs on one centred line, joined by arrows that touch
// both boxes. The process box is only as wide as its text. On a phone it
// stacks: operators, inputs, process, outputs, with arrows down.
function TransformationDiagram({
  drawing,
  label,
}: {
  drawing: TransformationDrawing
  label: string
}) {
  const empty = drawing.process === ""

  return (
    <figure aria-label={label} className="@container m-0 w-full">
      <div className="flex flex-col gap-2 @3xl:gap-0">
        <ul
          aria-label="Operators"
          className="grid grid-cols-1 gap-2 @sm:grid-cols-2 @3xl:grid-cols-5 @3xl:gap-0"
        >
          {drawing.operators.map((operator) => (
            <li
              key={operator.group}
              className="relative flex min-w-0 flex-col @3xl:px-1.5 @3xl:pb-4"
            >
              <Entries
                title={operator.group}
                entries={operator.entries}
                className="flex-1"
              />
              <span
                aria-hidden
                className="diagram-wire absolute bottom-0 left-1/2 hidden h-4 w-px @3xl:block"
              />
            </li>
          ))}
        </ul>
        {/* The bar joining the operators, from the first box's middle to the
            last's, and the line down from its middle to the process. */}
        <div aria-hidden className="relative hidden h-3 @3xl:block">
          <span className="diagram-wire absolute inset-x-[10%] top-0 h-px" />
          <span className="diagram-wire absolute top-0 left-1/2 h-full w-px" />
        </div>
        <Arrow className="@3xl:hidden" />
        <div className="grid grid-cols-1 gap-2 @3xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] @3xl:gap-0">
          <div className="flex flex-col items-stretch gap-2 @3xl:flex-row @3xl:items-center @3xl:justify-end @3xl:gap-0">
            <Entries
              title="Inputs"
              entries={drawing.inputs}
              tags
              className="@3xl:w-fit @3xl:max-w-[16rem] @3xl:min-w-[9rem]"
            />
            <Arrow className="@3xl:hidden" />
            <span aria-hidden className="diagram-arrow hidden @3xl:block" />
          </div>
          <div className="flex flex-col items-stretch @3xl:items-center">
            <span
              aria-hidden
              className="diagram-wire diagram-drop hidden min-h-3 w-px flex-1 @3xl:block"
            />
            <div
              data-empty={empty || undefined}
              className="diagram-process @3xl:max-w-[20rem]"
            >
              <p className="text-base break-words">
                {empty ? (
                  "Transformation process"
                ) : (
                  <>
                    <span className="sr-only">Transformation process: </span>
                    {drawing.process}
                  </>
                )}
              </p>
            </div>
            <span aria-hidden className="hidden flex-1 @3xl:block" />
          </div>
          <div className="flex flex-col items-stretch gap-2 @3xl:flex-row @3xl:items-center @3xl:justify-start @3xl:gap-0">
            <span aria-hidden className="diagram-arrow hidden @3xl:block" />
            <Arrow className="@3xl:hidden" />
            <Entries
              title="Outputs"
              entries={drawing.outputs}
              tags
              className="@3xl:w-fit @3xl:max-w-[16rem] @3xl:min-w-[9rem]"
            />
          </div>
        </div>
      </div>
    </figure>
  )
}

// An operations flow, such as P3a.2's: one box per stage in the table's
// order, all the same size, "SID Stage" over its operators, with Start and
// End as badges. The arrow into a box sits before it, so when the boxes wrap
// onto a new line the line starts with the arrow in, never ends on one. A
// stage with nothing written yet is an empty outline. On a phone the boxes
// stack top to bottom.
function OperationsFlowDiagram({
  drawing,
  label,
}: {
  drawing: OperationsFlowDrawing
  label: string
}) {
  return (
    <figure aria-label={label} className="@container m-0 w-full">
      <ol className="flex flex-col items-stretch gap-2 @3xl:flex-row @3xl:flex-wrap @3xl:items-center @3xl:gap-y-4">
        {drawing.stages.map((stage, index) => {
          const previous = drawing.stages[index - 1]
          const next = drawing.stages[index + 1]
          const joined = previous?.downstream === stage.sid
          const empty = stage.stage === "" && stage.operators.length === 0

          const jump =
            stage.downstream !== undefined && stage.downstream !== next?.sid
              ? stage.downstream
              : undefined

          return (
            <li
              key={stage.sid}
              className="flex flex-col items-stretch gap-2 @3xl:flex-row @3xl:items-center"
            >
              {joined && <Arrow wide="right" />}
              <div data-empty={empty || undefined} className="flow-stage">
                <p className="line-clamp-2 text-sm break-words">
                  <span className="font-medium">{stage.sid}</span>
                  {!empty && <> {stage.stage === "" ? EMPTY : stage.stage}</>}
                  {empty && (
                    <span className="sr-only"> Nothing written yet</span>
                  )}
                </p>
                {stage.operators.length > 0 && (
                  <p className="line-clamp-1 text-xs break-words text-muted-foreground">
                    <span className="sr-only">Operators: </span>
                    {stage.operators.join(" | ")}
                  </p>
                )}
                {!empty && (stage.starts || stage.ends || jump) && (
                  <div className="mt-auto flex flex-wrap items-center gap-1.5">
                    {stage.starts && (
                      <Badge variant="secondary">
                        <PlayIcon aria-hidden />
                        Start
                      </Badge>
                    )}
                    {stage.ends && (
                      <Badge variant="secondary">
                        <FlagCheckeredIcon aria-hidden />
                        End
                      </Badge>
                    )}
                    {jump && (
                      <span className="text-xs text-muted-foreground">
                        Then {jump}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </figure>
  )
}

// A diagram the app draws from the record, by its kind.
export function DiagramField({
  drawing,
  label,
}: {
  drawing: Drawing
  label: string
}) {
  switch (drawing.kind) {
    case "transformation":
      return <TransformationDiagram drawing={drawing} label={label} />
    case "operationsFlow":
      return <OperationsFlowDiagram drawing={drawing} label={label} />
    case "chart":
      return <ChartDiagram drawing={drawing} label={label} />
  }
}
