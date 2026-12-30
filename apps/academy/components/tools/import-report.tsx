import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { cn } from "@imhogen/ui/lib/utils"

import { ChangedValues } from "@/components/phases/changed-values"
import { Line } from "@/components/table-line"
import {
  countChanges,
  importMessages,
  type AnswerChange,
  type ChangedCell,
  type FieldChanges,
  type ImportReport,
} from "@/lib/import-data"

type Row = { answer: string; says: string }

// The mistakes of a file, or what is not taken of it.
function AnswerTable({
  title,
  columns: [first, second],
  rows,
}: {
  title: string
  columns: [string, string]
  rows: Row[]
}) {
  return (
    <TableBox title={`${title}, ${rows.length}`}>
      <div className="look-text-small @container">
        <DataTable
          label={title}
          columns={[first, second]}
          widths={widthsOf(["text", "text"])}
        >
          {rows.map(({ answer, says }) => (
            <DataRow key={`${answer}\n${says}`}>
              <DataCell label={first}>
                <Line typed>{answer}</Line>
              </DataCell>
              <DataCell label={second}>
                <Line typed>{says}</Line>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      </div>
    </TableBox>
  )
}

function Cell({ cell: { label, now, was } }: { cell: ChangedCell }) {
  const value = (
    <dd
      className={cn(
        "look-text-small flex min-w-0 flex-col px-4 py-2.5",
        was !== undefined && "changed-answer"
      )}
    >
      {was === undefined ? (
        <Line typed>{now}</Line>
      ) : (
        <ChangedValues values={{ was, now }} />
      )}
    </dd>
  )

  return (
    <div
      className={cn(
        "border-t border-(--look-hair)",
        label &&
          "grid grid-cols-1 @md:grid-cols-[minmax(0,1.5fr)_minmax(0,2.5fr)]"
      )}
    >
      <dt
        className={cn(
          label
            ? "look-beside bg-(--look-hover) px-4 py-2.5 break-words @md:border-r @md:border-(--look-hair)"
            : "sr-only"
        )}
      >
        {label || "New value"}
      </dt>
      {value}
    </div>
  )
}

// A row's cells under the item of a grid they belong to, or all together.
function underItems(cells: readonly ChangedCell[]) {
  const groups: { under: string; cells: ChangedCell[] }[] = []

  for (const cell of cells) {
    const under = cell.under ?? ""
    const last = groups.at(-1)

    if (last?.under === under) {
      last.cells.push(cell)
    } else {
      groups.push({ under, cells: [cell] })
    }
  }

  return groups
}

function Change({ change: { name, note, cells } }: { change: AnswerChange }) {
  return (
    <li className="border-(--look-hair) not-first:border-t-4 not-first:border-double">
      {(name || note) && (
        <p className="look-text-small flex flex-wrap items-center gap-x-3 px-4 py-2.5">
          {name && (
            <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
              {name}
            </span>
          )}
          {note && <span className="look-ink-quiet">{note}</span>}
        </p>
      )}
      {underItems(cells).map((group, index) => (
        <div key={index}>
          {group.under && (
            <p className="look-text-small border-t border-(--look-hair) px-4 py-2.5 [overflow-wrap:anywhere]">
              {group.under}
            </p>
          )}
          <dl>
            {group.cells.map((cell, place) => (
              <Cell key={place} cell={cell} />
            ))}
          </dl>
        </div>
      ))}
    </li>
  )
}

function ChangesOf({ field: { label, changes } }: { field: FieldChanges }) {
  return (
    <TableBox title={label}>
      <ul className="@container *:first:[&>div:first-child>dl>div:first-child]:border-t-0">
        {changes.map((change, index) => (
          <Change key={index} change={change} />
        ))}
      </ul>
    </TableBox>
  )
}

// What a data file would do to the screen, as groups of label and answer like the ERM's
// changed request. A list with nothing in it is left out.
export function ImportReportLists({
  report: { toCorrect, changes, notTaken },
}: {
  report: ImportReport
}) {
  return (
    <>
      {toCorrect.length > 0 && (
        <AnswerTable
          title="To correct"
          columns={["Answer", "What is wrong"]}
          rows={toCorrect.map(({ answer, problem }) => ({
            answer,
            says: problem,
          }))}
        />
      )}
      {changes.length > 0 && (
        <section aria-label="Changes" className="flex flex-col gap-3">
          <h2 className="look-label">Changes, {countChanges(changes)}</h2>
          {changes.map((field) => (
            <ChangesOf key={field.field} field={field} />
          ))}
        </section>
      )}
      {toCorrect.length === 0 && changes.length === 0 && (
        <p className="look-text-small">{importMessages.noChange}</p>
      )}
      {notTaken.length > 0 && (
        <AnswerTable
          title="Not taken"
          columns={["In the file", "Why"]}
          rows={notTaken.map(({ answer, why }) => ({ answer, says: why }))}
        />
      )}
    </>
  )
}

const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}.`

// The same in one line, which a screen reader hears once the file is checked.
export function reportInWords({ toCorrect, changes, notTaken }: ImportReport) {
  const count = countChanges(changes)

  return [
    toCorrect.length > 0
      ? counted(toCorrect.length, "answer to correct", "answers to correct")
      : count > 0
        ? counted(count, "change", "changes")
        : importMessages.noChange,
    ...(notTaken.length > 0
      ? [counted(notTaken.length, "answer not taken", "answers not taken")]
      : []),
  ].join(" ")
}
