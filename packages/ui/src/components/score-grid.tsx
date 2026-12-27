"use client"

import { PlusIcon, TrashIcon } from "@phosphor-icons/react"
import { useState } from "react"

import { controlClass } from "@imhogen/ui/components/field-control"
import { RowCommentButton } from "@imhogen/ui/components/row-comments"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@imhogen/ui/components/ui/alert-dialog"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { namedRows } from "@imhogen/engine/fields/comment-rows"
import { headingOf } from "@imhogen/ui/lib/headings"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import {
  allowedScoreText,
  bandOf,
  emptyGroup,
  groupBelieves,
  groupTitle,
  groupTotal,
  scoreFromText,
  shownScore,
  sourceCount,
  type ScoreGridGroup,
  type ScoreGridValue,
} from "@imhogen/engine/fields/score-grid"
import type { ScoreGridField } from "@imhogen/engine/tools/define-tool"
import { cn } from "@imhogen/ui/lib/utils"

type Props = {
  field: ScoreGridField
  value: ScoreGridValue
  title: string
  readOnly: boolean
  messages: string[]
  onChange: (value: ScoreGridValue) => void
  // Put before every HTML id (ToolForm).
  idPrefix?: string
}

type Bounds = ScoreGridField["scores"][number]

// One score as it is typed: only digits in bounds are taken, such as "0.8"
// for 0 to 1 with two places; "1.2" or "abc" never reach the box. The text
// is kept while it is typed, so "0." stays until the next digit.
function ScoreInput({
  value,
  bounds,
  label,
  disabled,
  onChange,
}: {
  value: number | null | undefined
  bounds: Bounds
  label: string
  disabled: boolean
  onChange: (value: number | null) => void
}) {
  const stored = value ?? null
  const [text, setText] = useState(stored === null ? "" : String(stored))
  const [held, setHeld] = useState(stored)

  // The value changed from outside, such as a group removed before it.
  if (stored !== held) {
    setHeld(stored)
    setText(stored === null ? "" : String(stored))
  }

  return (
    <Input
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      disabled={disabled}
      value={text}
      className={cn(controlClass, "w-full min-w-16 tabular-nums")}
      onChange={(event) => {
        const next = event.target.value.trim()

        if (!allowedScoreText(next, bounds)) {
          return
        }

        const number = scoreFromText(next, bounds)

        setText(next)
        setHeld(number)
        onChange(number)
      }}
    />
  )
}

// A value the app works out, read as text with no box.
function Worked({ label, value }: { label: string; value: string }) {
  return (
    <Input
      readOnly
      tabIndex={-1}
      aria-label={label}
      value={value === "" ? "-" : value}
      className={cn(
        controlClass,
        "system-input w-full text-foreground tabular-nums"
      )}
    />
  )
}

function hasAnswers(group: ScoreGridGroup) {
  return (
    Boolean(group.decision) ||
    Boolean(group.remarks?.trim()) ||
    group.scores.some((scores) =>
      Object.values(scores).some((score) => score !== null)
    )
  )
}

// A score grid, such as P4.3's Believe evaluation matrix: the criteria down
// the side and one group of columns per synthesis, each with its typed
// scores and the Believe value the app works out, and each synthesis's
// total under them. The syntheses started from the source tool stay; the
// person adds more and removes the ones they added. On a phone a switcher
// shows one synthesis at a time. The decision summary follows as a box of
// its own, one row per synthesis.
export function ScoreGrid({
  field,
  value,
  title,
  readOnly,
  messages,
  onChange,
  idPrefix = "",
}: Props) {
  const [active, setActive] = useState(0)
  const [removing, setRemoving] = useState<number>()
  const groups = value.groups
  const fixed = sourceCount(value)
  const current = Math.min(active, Math.max(groups.length - 1, 0))
  const errorId = `${idPrefix}${field.key}-error`
  const titleOf = (index: number) => groupTitle(field, value, index)

  function setGroup(index: number, next: ScoreGridGroup) {
    onChange({
      groups: groups.map((each, at) => (at === index ? next : each)),
    })
  }

  function setScore(
    index: number,
    row: number,
    key: string,
    score: number | null
  ) {
    const group = groups[index]!

    setGroup(index, {
      ...group,
      scores: field.rows.map((_, at) =>
        at === row
          ? { ...group.scores[at], [key]: score }
          : (group.scores[at] ?? {})
      ),
    })
  }

  function add() {
    onChange({ groups: [...groups, emptyGroup(field.rows.length)] })
    setActive(groups.length)
  }

  function remove(index: number) {
    onChange({ groups: groups.filter((_, at) => at !== index) })
    setActive((was) => Math.max(0, Math.min(was, groups.length - 2)))
    setRemoving(undefined)
  }

  function askToRemove(index: number) {
    if (hasAnswers(groups[index]!)) {
      setRemoving(index)
    } else {
      remove(index)
    }
  }

  // A criterion's comments, once and not for each synthesis.
  const commentRows = namedRows(field, [])

  const commentButton = (row: number) =>
    commentRows[row] && (
      <RowCommentButton
        row={{
          field: field.key,
          table: headingOf(field.label),
          ...commentRows[row],
        }}
      />
    )

  const removable = (index: number) => !readOnly && index >= fixed

  const removeButton = (index: number) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={`Remove ${titleOf(index)}`}
      onClick={() => askToRemove(index)}
    >
      <TrashIcon aria-hidden className="size-5" />
    </Button>
  )

  const scoreCell = (index: number, row: number, bounds: Bounds) => (
    <ScoreInput
      value={groups[index]?.scores[row]?.[bounds.key]}
      bounds={bounds}
      label={`${titleOf(index)}, criterion ${row + 1} ${bounds.label}`}
      disabled={readOnly}
      onChange={(score) => setScore(index, row, bounds.key, score)}
    />
  )

  const believes = groups.map((group) => groupBelieves(field, group))
  const totals = groups.map((group) => groupTotal(field, group))

  const errors = messages.length > 0 && (
    <ul id={errorId} className="flex flex-col gap-1 px-4 pb-3">
      {messages.map((message) => (
        <li key={message} className="text-sm text-destructive">
          {message}
        </li>
      ))}
    </ul>
  )

  const summaryWidths = widthsOf(["text", "short", "text", "standard", "long"])

  return (
    <>
      <TableBox title={title}>
        <div
          data-final={readOnly}
          aria-invalid={messages.length > 0 || undefined}
          aria-describedby={messages.length > 0 ? errorId : undefined}
          className="flex flex-col"
        >
          {/* Phone: one synthesis at a time. */}
          <div className="flex flex-col gap-4 p-4 md:hidden">
            <div
              role="group"
              aria-label={`${field.groupsName} to show`}
              className="flex flex-wrap gap-2"
            >
              {groups.map((_, index) => (
                <Button
                  key={index}
                  type="button"
                  size="sm"
                  variant={index === current ? "default" : "secondary"}
                  aria-pressed={index === current}
                  onClick={() => setActive(index)}
                >
                  {titleOf(index)}
                </Button>
              ))}
            </div>
            {groups.length > 0 && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{titleOf(current)}</p>
                  {removable(current) && removeButton(current)}
                </div>
                <ol className="flex flex-col gap-3">
                  {field.rows.map((criterion, row) => (
                    <li key={row} className="tile flex flex-col gap-3 p-3">
                      <p className="text-sm">
                        <span className="text-muted-foreground">
                          {row + 1}.
                        </span>{" "}
                        {criterion} {commentButton(row)}
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {field.scores.map((bounds) => (
                          <label
                            key={bounds.key}
                            className="flex flex-col gap-1 text-xs text-muted-foreground"
                          >
                            {bounds.label}
                            {scoreCell(current, row, bounds)}
                          </label>
                        ))}
                        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                          {field.believe.label}
                          <Worked
                            label={`${titleOf(current)}, criterion ${row + 1} ${field.believe.label}`}
                            value={shownScore(believes[current]?.[row])}
                          />
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
                <div className="flex items-center justify-between gap-3 text-sm font-semibold">
                  <span>{field.totalLabel}</span>
                  <span className="w-24">
                    <Worked
                      label={`${titleOf(current)} ${field.totalLabel}`}
                      value={shownScore(totals[current])}
                    />
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Wide: the whole table scrolls sideways when it does not fit. */}
          <div className="table-scroll hidden overflow-x-auto md:block">
            <table className="w-full min-w-max border-collapse text-sm">
              <thead className="column-header-row">
                <tr className="border-b border-foreground/20">
                  <th
                    rowSpan={2}
                    scope="col"
                    className="w-[28rem] min-w-72 border-r border-foreground/20 px-4 py-2 text-left align-bottom"
                  >
                    {field.rowLabel}
                  </th>
                  {groups.map((_, index) => (
                    <th
                      key={index}
                      colSpan={field.scores.length + 1}
                      scope="colgroup"
                      className="border-r border-foreground/20 px-4 py-1 text-left last:border-r-0"
                    >
                      <span className="flex min-h-9 items-center justify-between gap-2">
                        {titleOf(index)}
                        {removable(index) && removeButton(index)}
                      </span>
                    </th>
                  ))}
                </tr>
                <tr className="border-b border-foreground/20">
                  {groups.map((_, index) =>
                    [
                      ...field.scores.map((each) => each.label),
                      field.believe.label,
                    ].map((label, at, all) => (
                      <th
                        key={`${index}-${label}`}
                        scope="col"
                        className={cn(
                          "w-28 px-4 py-2 text-left",
                          at === all.length - 1
                            ? "border-r border-foreground/20 last:border-r-0"
                            : ""
                        )}
                      >
                        {label}
                      </th>
                    ))
                  )}
                </tr>
              </thead>
              <tbody>
                {field.rows.map((criterion, row) => (
                  <tr key={row} className="border-b border-foreground/20">
                    <th
                      scope="row"
                      className="border-r border-foreground/20 px-4 py-3 text-left font-normal"
                    >
                      <span className="text-muted-foreground">{row + 1}.</span>{" "}
                      {criterion} {commentButton(row)}
                    </th>
                    {groups.map((_, index) => [
                      ...field.scores.map((bounds) => (
                        <td
                          key={`${index}-${bounds.key}`}
                          className="px-2 py-2"
                        >
                          {scoreCell(index, row, bounds)}
                        </td>
                      )),
                      <td
                        key={`${index}-believe`}
                        className="border-r border-foreground/20 px-2 py-2 last:border-r-0"
                      >
                        <Worked
                          label={`${titleOf(index)}, criterion ${row + 1} ${field.believe.label}`}
                          value={shownScore(believes[index]?.[row])}
                        />
                      </td>,
                    ])}
                  </tr>
                ))}
                <tr>
                  <th
                    scope="row"
                    className="border-r border-foreground/20 px-4 py-3 text-left font-semibold"
                  >
                    {field.totalLabel}
                  </th>
                  {groups.map((_, index) => (
                    <td
                      key={index}
                      colSpan={field.scores.length + 1}
                      className="border-r border-foreground/20 px-2 py-2 font-semibold last:border-r-0"
                    >
                      <Worked
                        label={`${titleOf(index)} ${field.totalLabel}`}
                        value={shownScore(totals[index])}
                      />
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          {!readOnly && (
            <div className="border-t border-foreground/20 p-4">
              <Button
                type="button"
                variant="secondary"
                className="tile-action"
                onClick={add}
              >
                <PlusIcon aria-hidden />
                Add {field.groupName}
              </Button>
            </div>
          )}
        </div>
      </TableBox>

      <TableBox title={field.summary.label}>
        <div data-final={readOnly} className="@container">
          <DataTable
            label={field.summary.label}
            columns={[
              field.summary.idLabel,
              field.summary.scoreLabel,
              field.summary.bands.label,
              field.summary.decision.label,
              field.summary.remarks.label,
            ]}
            widths={summaryWidths}
          >
            {groups.map((group, index) => (
              <DataRow key={index}>
                <DataCell label={field.summary.idLabel}>
                  <p className="text-base text-foreground">{titleOf(index)}</p>
                </DataCell>
                <DataCell label={field.summary.scoreLabel}>
                  <Worked
                    label={`${titleOf(index)} ${field.summary.scoreLabel}`}
                    value={shownScore(totals[index])}
                  />
                </DataCell>
                <DataCell label={field.summary.bands.label}>
                  <p className="text-base text-foreground">
                    {bandOf(field, totals[index]) || "-"}
                  </p>
                </DataCell>
                <DataCell label={field.summary.decision.label}>
                  <Select
                    value={group.decision ?? ""}
                    disabled={readOnly}
                    onValueChange={(decision) =>
                      setGroup(index, { ...group, decision })
                    }
                  >
                    <SelectTrigger
                      aria-label={`${titleOf(index)} ${field.summary.decision.label}`}
                      className={cn(controlClass, "select-trigger w-full")}
                    >
                      <SelectValue placeholder="Choose an option" />
                    </SelectTrigger>
                    <SelectContent>
                      {field.summary.decision.options.map((option) => (
                        <SelectItem key={option} value={option}>
                          {option}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </DataCell>
                <DataCell label={field.summary.remarks.label}>
                  <Textarea
                    aria-label={`${titleOf(index)} ${field.summary.remarks.label}`}
                    disabled={readOnly}
                    value={group.remarks ?? ""}
                    className="field-sizing-content min-h-12 bg-background text-base md:text-base"
                    onChange={(event) =>
                      setGroup(index, { ...group, remarks: event.target.value })
                    }
                  />
                </DataCell>
              </DataRow>
            ))}
          </DataTable>
        </div>
        {errors}
      </TableBox>

      <AlertDialog
        open={removing !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            setRemoving(undefined)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {removing === undefined ? "" : titleOf(removing)}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Its scores, decision and remarks are removed with it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => removing !== undefined && remove(removing)}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
