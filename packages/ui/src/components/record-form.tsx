"use client"

import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react"
import { useRouter } from "next/navigation"
import { z } from "zod"

import { textOf } from "@imhogen/ui/components/field-control"
import { RecordUploads } from "@imhogen/ui/components/file-cell"
import { LeaveGuard } from "@imhogen/ui/components/leave-guard"
import { OnSiteSignaturePad } from "@imhogen/ui/components/on-site-signature-pad"
import { useRecordApp } from "@imhogen/ui/components/record-app"
import { useRowComments } from "@imhogen/ui/components/row-comments"
import {
  SendBackButton,
  SendBackForm,
  OpenForChangeNotice,
  SentBackNotice,
} from "@imhogen/ui/components/send-back"
import { ActionButton } from "@imhogen/ui/components/sheet-actions"
import { ToolForm } from "@imhogen/ui/components/tool-form"
import { Button } from "@imhogen/ui/components/ui/button"
import { namedRows } from "@imhogen/engine/fields/comment-rows"
import { itemGridsOf } from "@imhogen/engine/fields/item-grid"
import { isWaiting, keptColumnsOf } from "@imhogen/engine/fields/kept-ids"
import { rowPicksOf } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { FormValues } from "@imhogen/engine/fields/values"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import type { ConceptGridRowOptions } from "@imhogen/engine/fields/concept-grid"
import type { Fills } from "@imhogen/engine/tools/placeholders"
import type { OnSiteInput } from "@imhogen/engine/fields/on-site-signature"
import type { RowSignature } from "@imhogen/engine/fields/row-signature"
import {
  answersSendBack,
  sendsBackOnSubmit,
} from "@imhogen/engine/fields/send-back"
import { answerAt } from "@imhogen/ui/lib/answer-at"
import { showFirstWrong } from "@imhogen/ui/lib/first-wrong"
import { signOnPad } from "@imhogen/ui/lib/sign-on-pad"
import { keptPartsOf } from "@imhogen/ui/lib/use-form-steps"
import { useSaveShortcut } from "@imhogen/ui/lib/open-forms"
import { withOtherIds } from "@imhogen/ui/lib/kept-rows"
import { useAutosave } from "@imhogen/ui/lib/use-autosave"

type Result =
  | {
      status: "done"
      recordId: string
      updatedAt: string
      givenIds?: Record<string, string[]>
    }
  | {
      status: "invalid"
      errors: FieldError[]
      recordId?: string
      updatedAt?: string
    }
  | { status: "stale" }
  | { status: "error"; message: string }

type Save = {
  projectId: string
  toolId: string
  cycle: number
  values: FormValues
  expectedUpdatedAt?: string
}

type Props = {
  tool: ToolDefinition
  projectId: string
  cycle: number
  // What is saved, and the record it is in. Both are empty before the first
  // save.
  values: FormValues
  recordId?: string
  updatedAt?: string
  // What the system fills into the [bracketed] names of fixed text.
  fills?: Fills
  // What the server allows this person to do with the record now.
  canWrite: boolean
  canApprove: boolean
  signable: readonly string[]
  // The rows this person may sign now, such as a technician's row of a
  // submitted D8.3 or the WS's sign-off of a D8.1 task, and the step that
  // signs one, on the record shown: its submission (`submittedAt`, none
  // before the first) and its save (`updatedAt`).
  signableRows?: readonly RowSignature[]
  signRow?: (
    values: RowSignature & {
      recordId: string
      submittedAt: string | null
      updatedAt: string
      // A row signed on site, such as a D11.3 operator's.
      onSite?: OnSiteInput
    }
  ) => Promise<Result>
  submittedAt?: string | null
  save: (values: Save) => Promise<Result>
  // Left out for a screen that is submitted with others, such as Academy's,
  // submitted with its whole phase: there is no Submit then.
  submit?: (values: Save) => Promise<Result>
  // Needed only for a tool with signatures, and `approve` only for whoever may
  // approve.
  sign?: (values: {
    recordId: string
    fieldKey: string
    onSite?: OnSiteInput & { updatedAt: string }
  }) => Promise<Result>
  // Whether a signature given on site may be given now, asked before its
  // signing pad opens, such as D11.1's driver's on a complete waybill.
  checkSign?: (values: {
    recordId: string
    fieldKey: string
  }) => Promise<Result>
  approve?: (values: { recordId: string }) => Promise<Result>
  // A tool whose approval is sending something, such as D1.4: the button, and
  // what still stops it, said in words. Only given to whoever may send.
  send?: {
    missing: string[]
    run: (values: { recordId: string }) => Promise<Result>
    // What the button says, such as "Send calendar invite", and what it says
    // once done. "Send" and "Sent." when not given.
    label?: string
    done?: string
  }
  // Given to whoever may approve: returns the record to its writer, saying
  // why.
  sendBack?: (values: { recordId: string; reason: string }) => Promise<Result>
  // Why the approver sent this draft back, shown above the sheet.
  sentBack?: string
  // Why an approved change opened this record again, shown in the same place.
  openForChange?: string
  // What else the app says above the sheet, after those two.
  notes?: ReactNode
  // The writer's button once the record is out of their hands: Withdraw while
  // it waits for approval, Request a change once it is locked.
  writerAction?: ReactNode
  // Fields shown but not changed here, such as D4.2's conflict check for the
  // LE, or everything but it for the HE reviewing it.
  heldBack?: readonly string[]
  // The approver answering the fields only they fill, on a submitted record:
  // what they type saves, and there is no Submit.
  reviewing?: boolean
  // Per-row pick options for conceptGrid fields, by field key.
  conceptOptions?: Map<string, ConceptGridRowOptions>
  // Told what is typed, so something beside the form can follow it, such as Academy's
  // warnings. A row added since the page opened is in it under its stand-in, whose ID is
  // in `given` once it is saved. Keep it the same function between renders.
  onValuesChange?: (
    values: FormValues,
    given: ReadonlyMap<string, string>
  ) => void
  // Called once autosave finishes with the record's latest ID and timestamp.
  onSaved?: (record: { recordId: string; updatedAt: string }) => void
  // An answer the page was opened for, such as from a list of what is missing. It is marked
  // as a refused step marks it, until it is changed.
  missing?: FieldError
  // While something beside the form runs that replaces what it shows, such as accepting a
  // suggestion, nothing can be typed or pressed in it: that would be lost.
  working?: boolean
}

// Typed text that is empty is left out, since the server refuses an empty date
// or number and an empty text is the same as none. An inherited or
// system-filled value, or a read-only table, is the system's, so it is never
// sent.
function sendable(tool: ToolDefinition, values: FormValues): FormValues {
  const systems = new Set(
    tool.fields
      .filter(
        (field) =>
          field.inherited ||
          field.systemFilled ||
          (field.type === "table" && field.readOnly)
      )
      .map((field) => field.key)
  )

  // An empty table is the same as no table, so saving one never reads as an
  // edit that clears a signature.
  return Object.fromEntries(
    Object.entries(values).filter(
      ([key, value]) =>
        !systems.has(key) &&
        value !== "" &&
        value !== null &&
        !(Array.isArray(value) && value.length === 0)
    )
  )
}

const STALE = "Someone else saved this record. Reload to see their changes."

// The signature column of a row signed on site, such as D11.3's Operator
// Signature, or undefined for one signed in the app.
function onSiteColumn(tool: ToolDefinition, cell: RowSignature) {
  const table = tool.fields.find((field) => field.key === cell.field)

  const column =
    table?.type === "table"
      ? table.columns.find((each) => each.key === cell.column)
      : undefined

  return column?.type === "signature" && column.onSite ? column : undefined
}

const tableRows = z.array(z.record(z.string(), z.unknown()).catch({})).catch([])

const cellText = z.string().catch("")

// The text a row holds in `column`, such as a D11.3 operator's name, or "".
function rowText(values: FormValues, cell: RowSignature, column: string) {
  return cellText.parse(tableRows.parse(values[cell.field])[cell.row]?.[column])
}

// The buttons of the record screen and what they say back. The server decides
// everything; this only sends, shows what came back, and keeps what was typed
// when a save is refused.
export function RecordForm({
  tool,
  projectId,
  cycle,
  values,
  fills,
  recordId: savedRecordId,
  updatedAt: savedUpdatedAt,
  canWrite,
  canApprove,
  signable,
  signableRows = [],
  signRow,
  submittedAt,
  save,
  submit,
  sign,
  checkSign,
  approve,
  send,
  sendBack,
  sentBack,
  openForChange,
  notes,
  writerAction,
  heldBack = [],
  reviewing = false,
  conceptOptions,
  onValuesChange,
  onSaved,
  missing,
  working = false,
}: Props) {
  const router = useRouter()
  const { undo } = useRecordApp()
  const [pending, startTransition] = useTransition()
  const [sendingBack, setSendingBack] = useState(false)
  const [isAnswered, setIsAnswered] = useState(false)

  // The signature being given on site, its pad open, such as D11.1's
  // driver's, or a row's, such as a D11.3 operator's (`cell`), and the name
  // it starts on.
  // `updatedAt` is the record as checked, so a change made while the pad
  // is open is refused rather than signed for.
  const [pad, setPad] = useState<{
    fieldKey: string
    label: string
    startName: string
    updatedAt: string
    cell?: RowSignature
  }>()

  // A review decided by a select, such as P2.1's Overall Decision, offers
  // Approve on its approving answer and Send back on any other, as it is
  // picked; Send back gives the approver's own reason field.
  const decides = tool.reviewDecides

  const [decision, setDecision] = useState(
    decides ? values[decides.field] : undefined
  )

  const decided = decides !== undefined && textOf(decision) !== undefined

  // Every change is saved a moment after typing stops; a dropped connection
  // is tried again, and leaving asks first while anything typed is not saved.
  // A table with a signature in its rows, such as D8.1's tasks, is fetched
  // again once saved: an edited row loses its sign-off, which only the
  // server says.
  // A signature given on site, such as D11.1's driver's, is cleared by an
  // edit, which only the server says, so the same.
  const signedRows = tool.fields.some(
    (field) =>
      (field.type === "table" &&
        field.columns.some((column) => column.type === "signature")) ||
      (field.type === "signature" && field.onSite)
  )

  // The newest values typed, so a step saves them first.
  const typed = useRef<FormValues | null>(null)
  const rowComments = useRowComments()

  // Whether a row with comments was removed here since the page was read, or came
  // back. The Comments box says so, and only the server knows.
  function commentedRowsChanged() {
    return (rowComments?.commented ?? []).some(({ field, key, isThere }) => {
      const table = tool.fields.find((each) => each.key === field)

      if (!table || keptColumnsOf([table]).length === 0) {
        return false
      }

      const rows = namedRows(table, tableRows.parse(typed.current?.[field]))

      return rows.some((row) => row?.key === key) !== isThere
    })
  }

  const sheet = useAutosave({
    projectId,
    toolId: tool.id,
    cycle,
    recordId: savedRecordId,
    updatedAt: savedUpdatedAt,
    save,
    kept: keptColumnsOf(tool.fields),
    grids: itemGridsOf(tool.fields),
    picks: rowPicksOf(tool.fields),
    renewsFrom: undo?.savedRows === "asNew" ? values : undefined,
    onSaved: () => {
      if (sheet.latest.current.recordId && sheet.latest.current.updatedAt) {
        onSaved?.({
          recordId: sheet.latest.current.recordId,
          updatedAt: sheet.latest.current.updatedAt,
        })
      }

      if (signedRows || commentedRowsChanged()) {
        router.refresh()
      }
    },
  })

  // What was typed last, as the form handed it on. A save that gives a new row its ID
  // changes nothing typed, so it is told by itself.
  const lastHeld = useRef<FormValues | null>(null)
  const { given } = sheet

  useEffect(() => {
    if (lastHeld.current) {
      // An ID a row gave up leads to its new one.
      lastHeld.current = withOtherIds(
        keptPartsOf(tool.fields),
        lastHeld.current,
        (id) => (isWaiting(id) ? undefined : given.get(id))
      )
      onValuesChange?.(lastHeld.current, given)
    }
  }, [given, onValuesChange, tool.fields])

  // After a refused step the first thing marked is brought into view, once the
  // marks are drawn and the form can be used again: on a phone it can be far
  // from the button pressed.
  const form = useRef<HTMLDivElement>(null)

  useSaveShortcut(form, sheet.saveAsked, canWrite)

  const wasRefused = useRef(false)

  useEffect(() => {
    if (!pending && wasRefused.current) {
      wasRefused.current = false
      showFirstWrong(form.current)
    }
  }, [pending, sheet.errors])

  // Runs a step once what was typed is saved, so the step reads it. When that
  // save fails, the step does not run: it would read an older copy.
  // With `quiet`, a step that changes nothing, such as the check before a
  // signing pad opens, says nothing once done. `after` runs once it is done
  // with the record it gave back, `failed` once it is not.
  function run(
    step: (record: {
      recordId?: string
      updatedAt?: string
    }) => Promise<Result>,
    saidDone: string,
    {
      quiet = false,
      after,
      failed,
    }: {
      quiet?: boolean
      after?: (record: { recordId: string; updatedAt: string }) => void
      failed?: () => void
    } = {}
  ) {
    sheet.setMessage(undefined)
    sheet.setErrors([])
    sheet.setStale(false)
    startTransition(async () => {
      // A tool with no record yet is saved as it is on screen, which makes
      // the draft; otherwise only edits not saved yet go first.
      if (canWrite) {
        const saved =
          !sheet.latest.current.recordId && typed.current
            ? await sheet.saveNow(typed.current)
            : await sheet.flush()

        if (!saved) {
          // The save may have marked what is wrong. Nothing marked moves nothing.
          wasRefused.current = true

          return
        }
      }

      const result = await step(sheet.latest.current)

      if (result.status !== "done") {
        failed?.()
      }

      if (result.status === "done") {
        sheet.setRecord(result)
        after?.(result)

        if (quiet) {
          return
        }

        sheet.setMessage(saidDone)
        router.refresh()

        return
      }

      if (result.status === "stale") {
        sheet.setStale(true)

        return
      }

      if (result.status === "invalid") {
        sheet.setErrors(result.errors)
        wasRefused.current = true

        if (result.recordId && result.updatedAt) {
          sheet.setRecord({
            recordId: result.recordId,
            updatedAt: result.updatedAt,
          })
        }

        return
      }

      sheet.setMessage(result.message)
    })
  }

  const recordId = sheet.recordId

  // What a step found wrong says more than what the page was opened for.
  const errors =
    sheet.errors.length === 0 && missing && !isAnswered
      ? [missing]
      : sheet.errors

  return (
    <RecordUploads.Provider
      value={canWrite ? { projectId, toolId: tool.id } : null}
    >
      <div ref={form} className="flex flex-col gap-6">
        <SentBackNotice reason={sentBack} />
        <OpenForChangeNotice reason={openForChange} />
        {notes}
        <ToolForm
          tool={tool}
          values={values}
          fills={fills}
          errors={errors}
          given={sheet.given}
          readOnly={!canWrite}
          pending={pending || working}
          inert={working}
          recordId={recordId}
          signable={signable}
          signableRows={signRow ? signableRows : []}
          onSignRow={(cell) => {
            const column = onSiteColumn(tool, cell)

            // One given on site, such as a D11.3 operator's, opens its pad
            // once what was typed is saved, the name starting on the row's.
            if (column) {
              run(
                async (record) =>
                  record.recordId && record.updatedAt
                    ? {
                        status: "done",
                        recordId: record.recordId,
                        updatedAt: record.updatedAt,
                      }
                    : { status: "error", message: "Reload and try again." },
                "",
                {
                  quiet: true,
                  after: (record) =>
                    setPad({
                      fieldKey: cell.field,
                      label: `${column.label}, row ${cell.row + 1}`,
                      startName: rowText(values, cell, column.namedFrom ?? ""),
                      updatedAt: record.updatedAt,
                      cell,
                    }),
                }
              )

              return
            }

            run(
              async (record) =>
                record.recordId && record.updatedAt && signRow
                  ? signRow({
                      recordId: record.recordId,
                      ...cell,
                      submittedAt: submittedAt ?? null,
                      updatedAt: record.updatedAt,
                    })
                  : { status: "error", message: "Reload and try again." },
              "Signed."
            )
          }}
          message={sheet.footLine}
          submits={submit !== undefined && !tool.withoutSubmit && !reviewing}
          heldBack={heldBack}
          conceptOptions={conceptOptions}
          extraActions={
            send ? (
              <div className="flex flex-col gap-2 @md:items-end">
                <ActionButton
                  disabled={
                    pending ||
                    send.missing.length > 0 ||
                    (!recordId && !canWrite)
                  }
                  onClick={() => {
                    // A writer's tool with no record yet, such as D3.6, is
                    // saved as it is on screen first, which makes the draft.
                    typed.current ??= sendable(tool, values)
                    run(
                      async (record) =>
                        record.recordId
                          ? send.run({ recordId: record.recordId })
                          : {
                              status: "error",
                              message: "Reload and try again.",
                            },
                      send.done ?? "Sent."
                    )
                  }}
                >
                  {send.label ?? "Send"}
                </ActionButton>
                {send.missing.length > 0 && (
                  <p className="text-sm text-muted-foreground @md:text-right">
                    {send.label ?? "Send"} needs: {send.missing.join("; ")}.
                  </p>
                )}
              </div>
            ) : canApprove && recordId ? (
              <>
                {sendBack && decided && decision !== decides.approve && (
                  <ActionButton
                    variant="secondary"
                    disabled={pending}
                    onClick={() =>
                      run(
                        () => sendBack({ recordId, reason: "" }),
                        "Sent back to the writer."
                      )
                    }
                  >
                    Send back
                  </ActionButton>
                )}
                {sendBack && !decides && (
                  <SendBackButton
                    open={sendingBack}
                    disabled={pending}
                    onToggle={() => setSendingBack((open) => !open)}
                  />
                )}
                {/* A tool signed in turn is approved by a signature, and
                    a review answered so that it sends the work back, such
                    as D3.8 with the funds short, is only sent back. */}
                {approve &&
                  !tool.signInTurn &&
                  !answersSendBack(tool, values) &&
                  (!decides || decision === decides.approve) && (
                    <ActionButton
                      disabled={pending}
                      onClick={() =>
                        run(() => approve({ recordId }), "Approved.")
                      }
                    >
                      Approve
                    </ActionButton>
                  )}
              </>
            ) : (
              writerAction
            )
          }
          onSave={(held) => {
            if (decides) {
              setDecision(held[decides.field])
            }

            if (
              missing &&
              answerAt(tool, held, missing) !== answerAt(tool, values, missing)
            ) {
              setIsAnswered(true)
            }

            typed.current = sendable(tool, held)
            sheet.changed(typed.current)
            lastHeld.current = held
            onValuesChange?.(held, sheet.given)
          }}
          onSubmit={(held) => {
            // Enter in a field sends the form too. With no Submit there is
            // nothing to send: what is typed saves by itself.
            if (!submit) {
              return
            }

            typed.current = sendable(tool, held)
            run(
              (record) =>
                submit({
                  projectId,
                  toolId: tool.id,
                  cycle,
                  values: sheet.outgoing(sendable(tool, held)),
                  expectedUpdatedAt: record.updatedAt,
                }),
              sendsBackOnSubmit(tool, held)
                ? `Locked, and sent back to ${tool.sendsBackTo?.tools.join(" and ")}.`
                : tool.locksOnSubmit
                  ? "Submitted and locked."
                  : "Submitted."
            )
          }}
          onSign={(fieldKey, held) => {
            // Saved first as it is on screen, which also makes the draft on a
            // tool with none yet. The same values go with Submit later, so
            // the signature is not taken for an edit.
            typed.current = sendable(tool, held)

            // One given on site opens its pad once the record can take it;
            // what stops it shows under the fields.
            const field = tool.fields.find((each) => each.key === fieldKey)

            if (field?.type === "signature" && field.onSite && checkSign) {
              run(
                async (record) =>
                  record.recordId
                    ? checkSign({ recordId: record.recordId, fieldKey })
                    : { status: "error", message: "Reload and try again." },
                "",
                {
                  quiet: true,
                  after: (record) =>
                    setPad({
                      fieldKey,
                      label: field.label,
                      // A name the system keeps out of the form, such as
                      // D12.2's client contact, starts on the value read.
                      startName: field.namedFrom
                        ? (textOf(held[field.namedFrom]) ??
                          textOf(values[field.namedFrom]) ??
                          "")
                        : "",
                      updatedAt: record.updatedAt,
                    }),
                }
              )

              return
            }

            run(
              async (record) =>
                record.recordId && sign
                  ? sign({ recordId: record.recordId, fieldKey })
                  : { status: "error", message: "Reload and try again." },
              "Signed."
            )
          }}
        />
        <OnSiteSignaturePad
          label={pad?.label ?? ""}
          open={pad !== undefined}
          startName={pad?.startName ?? ""}
          pending={pending}
          onCancel={() => setPad(undefined)}
          onSign={(signed) => {
            if (!pad) {
              return
            }

            const close = () => setPad(undefined)

            // The pad stays open, its buttons waiting, until the signature
            // is in; what stops it then shows on the form.
            run(
              (record) =>
                signOnPad<Result>({
                  recordId: record.recordId,
                  submittedAt: submittedAt ?? null,
                  pad,
                  signed,
                  signRow,
                  sign,
                }),
              "Signed.",
              { after: close, failed: close }
            )
          }}
        />
        {/* Stays open, holding the reason, until the record has gone back. */}
        {sendBack && sendingBack && canApprove && recordId && (
          <SendBackForm
            pending={pending}
            onSend={(reason) =>
              run(
                () => sendBack({ recordId, reason }),
                answersSendBack(tool, values)
                  ? `Locked, and sent back to ${tool.sendsBackTo?.tools.join(" and ")}.`
                  : "Sent back to the writer."
              )
            }
            onCancel={() => setSendingBack(false)}
          />
        )}
        {sheet.stale && (
          <div
            role="alert"
            data-slot="record-stale"
            className="flex flex-col gap-3 border border-destructive/40 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm text-destructive">{STALE}</p>
            <Button
              type="button"
              variant="secondary"
              onClick={() => window.location.reload()}
            >
              Reload
            </Button>
          </div>
        )}
        <LeaveGuard active={canWrite && sheet.unsaved} flush={sheet.flush} />
      </div>
    </RecordUploads.Provider>
  )
}
