import { ArrowDownIcon, ArrowRightIcon } from "@phosphor-icons/react"

import {
  stageNotes,
  type Drawing,
  type OperationsFlowDrawing,
  type TransformationDrawing,
} from "@/lib/diagrams"
import { cn } from "@/lib/utils"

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

// One list of the diagram: the operands on one side, or one operator group.
function Entries({
  title,
  entries,
  className,
}: {
  title: string
  entries: string[]
  className?: string
}) {
  return (
    <div className={cn("tile flex min-w-0 flex-col gap-1.5", className)}>
      <h3 className="text-xs text-muted-foreground">{title}</h3>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{EMPTY}</p>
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

// A transformation diagram, such as CATK2.1's: the operator groups above
// the process box, each with an arrow down into it, the input operands on
// its left with an arrow in, and the output operands on its right with an
// arrow out. On a phone it stacks: operators, inputs, process, outputs.
function TransformationDiagram({
  drawing,
  label,
}: {
  drawing: TransformationDrawing
  label: string
}) {
  return (
    <figure aria-label={label} className="@container m-0 w-full">
      <div className="grid gap-2 @3xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,2fr)_auto_minmax(0,1fr)] @3xl:gap-x-3">
        <div className="flex flex-col gap-2 @3xl:col-start-3">
          <ul
            aria-label="Operators"
            className="grid grid-cols-1 gap-2 @sm:grid-cols-2 @3xl:grid-cols-5"
          >
            {drawing.operators.map((operator) => (
              <li key={operator.group} className="flex min-w-0 flex-col gap-2">
                <Entries
                  title={operator.group}
                  entries={operator.entries}
                  className="flex-1"
                />
                <Arrow className="hidden @3xl:flex" />
              </li>
            ))}
          </ul>
          <Arrow className="@3xl:hidden" />
        </div>
        <Entries
          title="Input operands"
          entries={drawing.inputs}
          className="@3xl:col-start-1 @3xl:row-start-2 @3xl:self-center"
        />
        <Arrow wide="right" className="@3xl:col-start-2 @3xl:row-start-2" />
        <div className="flex min-h-24 items-center justify-center rounded-[var(--radius-control)] bg-foreground p-4 text-center text-background @3xl:col-start-3 @3xl:row-start-2">
          <p className="text-base break-words">
            <span className="sr-only">Transformation process: </span>
            {drawing.process === "" ? EMPTY : drawing.process}
          </p>
        </div>
        <Arrow wide="right" className="@3xl:col-start-4 @3xl:row-start-2" />
        <Entries
          title="Output operands"
          entries={drawing.outputs}
          className="@3xl:col-start-5 @3xl:row-start-2 @3xl:self-center"
        />
      </div>
    </figure>
  )
}

// An operations flow, such as CATK2.2's: one box per stage in the table's
// order, "SID Stage" over its operators, with an arrow to the next box when
// the stage leads to it. On a phone the boxes stack top to bottom; wider,
// they run left to right and wrap.
function OperationsFlowDiagram({
  drawing,
  label,
}: {
  drawing: OperationsFlowDrawing
  label: string
}) {
  return (
    <figure aria-label={label} className="@container m-0 w-full">
      <ol className="flex flex-col items-stretch gap-2 @3xl:flex-row @3xl:flex-wrap @3xl:items-center">
        {drawing.stages.map((stage, index) => {
          const next = drawing.stages[index + 1]
          const notes = stageNotes(stage, next)

          return (
            <li
              key={stage.sid}
              className="flex flex-col items-stretch gap-2 @3xl:flex-row @3xl:items-center"
            >
              <div className="tile flex min-w-0 flex-col gap-1 @3xl:w-44">
                <p className="text-sm break-words">
                  {stage.sid} {stage.stage === "" ? EMPTY : stage.stage}
                </p>
                <p className="text-xs break-words text-muted-foreground">
                  <span className="sr-only">Operators: </span>
                  {stage.operators.length === 0
                    ? EMPTY
                    : stage.operators.join(" | ")}
                </p>
                {notes.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {notes.join(" · ")}
                  </p>
                )}
              </div>
              {next !== undefined && stage.downstream === next.sid && (
                <Arrow wide="right" />
              )}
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
  }
}
