"use client"

import { useState } from "react"

import { DrawingField } from "@/components/drawing-field"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  conceptNameAt,
  emptyConcept,
  isUneditedCopy,
  type ConceptGridValue,
} from "@/lib/concept-grid"
import type { DrawingValue } from "@/lib/drawing-value"
import { firstWordOf } from "@/lib/emphasis"
import type { ConceptGridField } from "@/lib/tool-definition"
import type { ConceptGridOption } from "@/lib/concept-grid"

type Props = {
  field: ConceptGridField
  value: ConceptGridValue
  // Per-row options from the source morphological matrix (same order as rows).
  options: ConceptGridOption[][]
  sourceRecordId: string | null
  recordId?: string
  readOnly: boolean
  invalid?: boolean
  describedBy?: string
  onChange: (value: ConceptGridValue) => void
}

function boldLead(name: string) {
  const { first, rest } = firstWordOf(name)

  if (!first) {
    return "—"
  }

  return (
    <>
      <span className="font-semibold">{first}</span>
      {rest}
    </>
  )
}

export function ConceptGrid({
  field,
  value,
  options,
  sourceRecordId,
  recordId,
  readOnly,
  invalid,
  describedBy,
  onChange,
}: Props) {
  const [active, setActive] = useState(0)
  const rows = value.rows
  const concepts = value.concepts
  const remarks = value.remarks ?? rows.map(() => "")

  const activeIndex = Math.min(active, Math.max(concepts.length - 1, 0))
  // Concepts taken from another tool (P4.2b takes P4.2a's) are fixed.
  const canEditConcepts = !readOnly && !field.conceptsFrom

  function commit(next: ConceptGridValue) {
    onChange(next)
  }

  function setConcepts(nextConcepts: ConceptGridValue["concepts"]) {
    commit({ ...value, concepts: nextConcepts, remarks })
  }

  function addConcept() {
    setConcepts([...concepts, emptyConcept(rows.length)])
    setActive(concepts.length)
  }

  function removeConcept(index: number) {
    const label = conceptNameAt(field.conceptName, index)

    if (!window.confirm(`Remove ${label}? This cannot be undone.`)) {
      return
    }

    const next = concepts.filter((_, i) => i !== index)

    setConcepts(next)
    setActive((current) => Math.max(0, Math.min(current, next.length - 1)))
  }

  function updateCell(
    conceptIndex: number,
    rowIndex: number,
    patch: Partial<{
      pick: string
      picture: DrawingValue | undefined
      copiedFrom: { pick: string; scene: string; image: string } | undefined
    }>
  ) {
    const next = concepts.map((concept, ci) => {
      if (ci !== conceptIndex) {
        return concept
      }

      const cells = rows.map((_, ri) => {
        const cell = concept.cells[ri] ?? {}

        if (ri !== rowIndex) {
          return cell
        }

        return { ...cell, ...patch }
      })

      return { ...concept, cells }
    })

    setConcepts(next)
  }

  function onPick(conceptIndex: number, rowIndex: number, pickId: string) {
    const option = (options[rowIndex] ?? []).find((o) => o.id === pickId)
    const cell = concepts[conceptIndex]?.cells[rowIndex] ?? {}
    const nextPicture = option?.picture

    const replacingEdited =
      cell.picture && !isUneditedCopy(cell) && (cell.pick ?? "") !== pickId

    if (replacingEdited) {
      const ok = window.confirm(
        `Replace your changes with ${pickId}'s picture?`
      )

      if (!ok) {
        return
      }
    }

    // Auto-replace when unedited copy, empty, or confirmed.
    if (nextPicture) {
      updateCell(conceptIndex, rowIndex, {
        pick: pickId,
        picture: { scene: nextPicture.scene, image: nextPicture.image },
        copiedFrom: {
          pick: pickId,
          scene: nextPicture.scene,
          image: nextPicture.image,
        },
      })
    } else {
      // No source picture: start blank.
      updateCell(conceptIndex, rowIndex, {
        pick: pickId,
        picture: undefined,
        copiedFrom: undefined,
      })
    }
  }

  function onPictureChange(
    conceptIndex: number,
    rowIndex: number,
    drawing: DrawingValue | null
  ) {
    // Editing makes the picture diverge from copiedFrom; that's the point.
    updateCell(conceptIndex, rowIndex, { picture: drawing ?? undefined })
  }

  function setRemark(rowIndex: number, text: string) {
    const next = rows.map((_, i) =>
      i === rowIndex ? text : (remarks[i] ?? "")
    )

    commit({ ...value, concepts, remarks: next })
  }

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">
        {concepts.length}{" "}
        {concepts.length === 1 ? field.conceptName : `${field.conceptName}s`}
      </p>
      {canEditConcepts && (
        <Button type="button" variant="secondary" onClick={addConcept}>
          + Add {field.conceptName}
        </Button>
      )}
    </div>
  )

  if (rows.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        {header}
        <p className="text-sm text-muted-foreground">
          No {field.nameLabel.toLowerCase()}s are available yet. Lock the
          function structure first.
        </p>
      </div>
    )
  }

  return (
    <div
      className="flex flex-col gap-4"
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
    >
      {header}

      {/* Phone: concept switcher, one concept at a time as a list of functions. */}
      <div className="flex flex-col gap-4 md:hidden">
        {concepts.length > 0 && (
          <div className="flex flex-wrap gap-2" aria-label="Concepts">
            {concepts.map((_, i) => (
              <Button
                key={i}
                type="button"
                variant={i === activeIndex ? "default" : "secondary"}
                size="sm"
                onClick={() => setActive(i)}
              >
                {conceptNameAt(field.conceptName, i)}
              </Button>
            ))}
          </div>
        )}

        {concepts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No concepts yet.</p>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">
                {conceptNameAt(field.conceptName, activeIndex)}
              </p>
              {canEditConcepts && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removeConcept(activeIndex)}
                >
                  Remove
                </Button>
              )}
            </div>

            {rows.map((row, rowIndex) => {
              const cell = concepts[activeIndex]?.cells[rowIndex] ?? {}
              const rowOptions = options[rowIndex] ?? []

              return (
                <div
                  key={rowIndex}
                  className="rounded-md border border-border p-3"
                >
                  <p className="mb-2 text-sm font-medium">
                    <span className="text-muted-foreground">
                      {rowIndex + 1}
                    </span>{" "}
                    {boldLead(row.name)}
                  </p>
                  <div className="flex flex-col gap-3">
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="text-muted-foreground">Pick</span>
                      <Select
                        value={cell.pick ?? ""}
                        onValueChange={(v) => onPick(activeIndex, rowIndex, v)}
                        disabled={readOnly}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Choose a principle or organ" />
                        </SelectTrigger>
                        <SelectContent>
                          {rowOptions.map((opt) => (
                            <SelectItem key={opt.id} value={opt.id}>
                              {opt.id}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </label>
                    <div className="flex flex-col gap-1">
                      <span className="text-sm text-muted-foreground">
                        Sketch
                      </span>
                      <DrawingField
                        id={`${field.key}-${activeIndex}-${rowIndex}-drawing`}
                        label={`${conceptNameAt(field.conceptName, activeIndex)} ${row.name} sketch`}
                        value={cell.picture}
                        recordId={sourceRecordId ?? recordId}
                        readOnly={readOnly}
                        onChange={(drawing) =>
                          onPictureChange(activeIndex, rowIndex, drawing)
                        }
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Desktop: grid scrolls sideways, FID/name column held in place. */}
      <div className="hidden md:block">
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-max border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="sticky left-0 z-10 min-w-14 border-r border-border bg-muted/30 px-3 py-2 text-left font-medium">
                  {field.rowLabel}
                </th>
                <th className="sticky left-14 z-10 min-w-56 border-r border-border bg-muted/30 px-3 py-2 text-left font-medium">
                  {field.nameLabel}
                </th>
                {concepts.map((_, i) => (
                  <th
                    key={i}
                    className="min-w-72 border-r border-border px-3 py-2 text-left font-medium last:border-r-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>{conceptNameAt(field.conceptName, i)}</span>
                      {canEditConcepts && (
                        <button
                          type="button"
                          className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                          onClick={() => removeConcept(i)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </th>
                ))}
                <th className="min-w-56 px-3 py-2 text-left font-medium">
                  {field.remarks.label}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr
                  key={rowIndex}
                  className="border-b border-border align-top last:border-b-0"
                >
                  <td className="sticky left-0 z-10 border-r border-border bg-background px-3 py-2 text-muted-foreground">
                    {rowIndex + 1}
                  </td>
                  <td className="sticky left-14 z-10 border-r border-border bg-background px-3 py-2">
                    {boldLead(row.name)}
                  </td>
                  {concepts.map((concept, conceptIndex) => {
                    const cell = concept.cells[rowIndex] ?? {}
                    const rowOptions = options[rowIndex] ?? []

                    return (
                      <td
                        key={conceptIndex}
                        className="border-r border-border px-3 py-2 last:border-r-0"
                      >
                        <div className="flex flex-col gap-2">
                          <Select
                            value={cell.pick ?? ""}
                            onValueChange={(v) =>
                              onPick(conceptIndex, rowIndex, v)
                            }
                            disabled={readOnly}
                          >
                            <SelectTrigger
                              className="w-full"
                              aria-label={`${conceptNameAt(field.conceptName, conceptIndex)} function ${rowIndex + 1} pick`}
                            >
                              <SelectValue placeholder="Choose a principle or organ" />
                            </SelectTrigger>
                            <SelectContent>
                              {rowOptions.map((opt) => (
                                <SelectItem key={opt.id} value={opt.id}>
                                  {opt.id}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <DrawingField
                            id={`${field.key}-d-${conceptIndex}-${rowIndex}-drawing`}
                            label={`${conceptNameAt(field.conceptName, conceptIndex)} ${row.name} sketch`}
                            value={cell.picture}
                            recordId={sourceRecordId ?? recordId}
                            readOnly={readOnly}
                            onChange={(drawing) =>
                              onPictureChange(conceptIndex, rowIndex, drawing)
                            }
                          />
                        </div>
                      </td>
                    )
                  })}
                  <td className="px-3 py-2">
                    <Textarea
                      className="min-h-24"
                      value={remarks[rowIndex] ?? ""}
                      onChange={(e) => setRemark(rowIndex, e.target.value)}
                      disabled={readOnly}
                      aria-label={`Remarks for function ${rowIndex + 1}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {concepts.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {field.conceptsFrom
            ? `No concepts yet. They come from the locked ${field.conceptsFrom.tool}.`
            : "No concepts yet. Add one to start."}
        </p>
      )}
    </div>
  )
}
