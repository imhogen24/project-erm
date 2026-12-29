"use client"

import { useId, useRef, useState } from "react"
import { z } from "zod"

import type { FormValues } from "@imhogen/engine/fields/values"
import { BackLink } from "@imhogen/ui/components/back-link"
import { controlClass } from "@imhogen/ui/components/field-control"
import { LeaveGuard } from "@imhogen/ui/components/leave-guard"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { TableBox } from "@imhogen/ui/components/sheet-table"
import { ActionButton } from "@imhogen/ui/components/sheet-actions"
import { Field, FieldError, FieldLabel } from "@imhogen/ui/components/ui/field"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { useAutosaveOf } from "@imhogen/ui/lib/use-autosave"
import { cn } from "@imhogen/ui/lib/utils"
import { AskFirst } from "@/components/ask-first"
import {
  deleteEmailAction,
  saveEmailAction,
  sendEmailAction,
} from "@/lib/project-email-actions"
import {
  attachmentMessages,
  emailPicksSchema,
  pdfCountText,
  pickKey,
  type EmailPick,
} from "@/lib/project-emails/attachments"
import {
  addressProblems,
  composedOf,
  emailFieldNames,
  emailLabels,
  emailMessages,
  longest,
  MOST_UNANSWERED,
  problemsOf,
  recipientText,
  subjectText,
  type EmailFieldName,
  type EmailProblem,
  type EmailValues,
} from "@/lib/project-emails/rules"
import { emailsPath } from "@/lib/project-paths"
import type { DraftAttachment, DraftEmail } from "@/lib/project-emails/shown"

import { DraftPdfsBox } from "./draft-pdfs-box"
import {
  DraftBoxes,
  EMAIL_STATE_ID,
  EmailPreview,
  EmailStateChip,
} from "./email-parts"

const isRequired = (name: EmailFieldName) =>
  name !== "organisation" && name !== "copiesTo"

const longTexts: Partial<Record<EmailFieldName, string>> = {
  copiesTo: "min-h-24 text-base text-foreground md:text-base",
  message: "min-h-80 text-base text-foreground md:text-base",
}

// The one copy of a draft on the screen: what is typed and what is attached. The
// fields, the box PDFs, Preview and Send are drawn from it, and every change of it goes
// to the autosave whole, so the screen and the save never hold different PDFs.
type Draft = {
  values: EmailValues
  picks: EmailPick[]
}

const picksOf = (files: readonly EmailPick[]): EmailPick[] =>
  files.map(({ kind, targetId }) => ({ kind, targetId }))

const samePicks = (one: readonly EmailPick[], other: readonly EmailPick[]) =>
  one.length === other.length &&
  one.every((pick, index) => pickKey(pick) === pickKey(other[index]!))

const toFormValues = ({ values, picks }: Draft): FormValues => ({
  ...values,
  picks: picksOf(picks),
})

const draftSchema = z.object({
  recipientName: z.string(),
  organisation: z.string(),
  recipientEmail: z.string(),
  copiesTo: z.string(),
  subject: z.string(),
  message: z.string(),
  picks: emailPicksSchema,
})

const fromFormValues = (payload: FormValues): Draft => {
  const { picks, ...values } = draftSchema.parse(payload)

  return { values, picks }
}

const rowsByKey = (files: readonly DraftAttachment[]) =>
  new Map(files.map((file) => [pickKey(file), file]))

type Props = { projectId: string; email: DraftEmail }

// A draft that saves by itself. Until something is typed, attached or removed, a page that was read
// again brings what somebody else wrote. After that the copy on the screen stays, and
// saving it over a newer one is refused.
export function EmailDraft({ projectId, email }: Props) {
  const [held, setHeld] = useState(email)
  const [isTyped, setIsTyped] = useState(false)

  if (!isTyped && held.savedAt !== email.savedAt) {
    setHeld(email)
  }

  return (
    <DraftSheet
      key={held.savedAt}
      projectId={projectId}
      email={{
        ...email,
        savedAt: held.savedAt,
        values: held.values,
        files: held.files,
      }}
      onTyped={() => setIsTyped(true)}
    />
  )
}

function DraftSheet({
  projectId,
  email: {
    id,
    savedAt,
    values: saved,
    facts,
    hasSupervisor,
    files: savedFiles,
    attachable,
    may,
  },
  onTyped,
}: Props & { onTyped: () => void }) {
  const [start] = useState({ savedAt, values: saved, files: savedFiles })

  const [draft, setDraft] = useState<Draft>({
    values: start.values,
    picks: picksOf(start.files),
  })

  // The same draft, read by a change that comes before the screen is drawn again.
  const draftRef = useRef(draft)
  // The rows as the server last named them, for the picks it knows.
  const [named, setNamed] = useState(() => rowsByKey(start.files))
  // The picks the server holds, which a refusal of new ones goes back to.
  const accepted = useRef(draft.picks)
  // What the server said when it refused the picks.
  const [refusedPicks, setRefusedPicks] = useState<string>()
  // The field that is typed in now, when nothing was wrong with it. It is left alone
  // until the person goes on to another.
  const [typing, setTyping] = useState<EmailFieldName>()
  // Once Send found something missing, each field says what it needs until it has it.
  const [asked, setAsked] = useState(false)
  // Somebody else saved it, or sent it, meanwhile.
  const [outdated, setOutdated] = useState<string>()
  // What was sent and never answered, since the last answer.
  const unanswered = useRef<EmailValues[]>([])
  const sheetBox = useRef<HTMLDivElement>(null)
  const missingList = useRef<HTMLUListElement>(null)
  const latestSavedAt = useRef(start.savedAt)

  const sheet = useAutosaveOf({
    recordId: id,
    updatedAt: start.savedAt,
    staleLine: "Not saved.",
    save: async ({ values: payload, expectedUpdatedAt }) => {
      const sent = fromFormValues(payload)
      const earlier = unanswered.current

      // Forgotten once an answer comes. When none does, this copy may be saved or not.
      unanswered.current = [...earlier, sent.values].slice(-MOST_UNANSWERED)

      const result = await saveEmailAction({
        projectId,
        emailId: id,
        values: sent.values,
        picks: sent.picks,
        expectedSavedAt: expectedUpdatedAt ?? latestSavedAt.current,
        unanswered: earlier,
      })

      unanswered.current = []

      if (result.status === "outdated") {
        setOutdated(result.message)

        return { status: "stale" }
      }

      if (result.status === "done") {
        latestSavedAt.current = result.savedAt
        accepted.current = sent.picks
        setNamed(rowsByKey(result.files))

        return { status: "done", recordId: id, updatedAt: result.savedAt }
      }

      // The server refused the picks themselves. They go back to the ones it holds, in
      // the one draft, with what was typed meanwhile, and that draft is saved.
      if (!samePicks(sent.picks, accepted.current)) {
        setRefusedPicks(result.message)
        put({ ...draftRef.current, picks: accepted.current })
      }

      return result
    },
  })

  const options = new Map(
    attachable.flatMap(({ items }) =>
      items.map((item): [string, DraftAttachment] => [
        pickKey(item),
        { ...item, isMissing: false },
      ])
    )
  )

  const files = draft.picks.flatMap((pick) => {
    const key = pickKey(pick)

    return named.get(key) ?? options.get(key) ?? []
  })

  const { values } = draft

  const problems: EmailProblem[] = [
    ...problemsOf(values),
    ...files
      .filter(({ isMissing }) => isMissing)
      .map(({ name }) => {
        const line = attachmentMessages.pickGone(name)

        return { message: line, line }
      }),
    ...(hasSupervisor
      ? []
      : [
          {
            message: emailMessages.noSupervisor,
            line: emailMessages.noSupervisor,
          },
        ]),
  ]

  const marked = (asked ? problems : addressProblems(values)).filter(
    ({ field }) => asked || field !== typing
  )

  const shown = composedOf(values, facts)

  // The one way the draft changes. The autosave gets the whole of it, so its next save,
  // its retry after a dropped connection, Send and leaving all carry what the screen shows.
  function put(next: Draft) {
    draftRef.current = next
    setDraft(next)
    onTyped()
    sheet.changed(toFormValues(next))
  }

  function change(field: EmailFieldName, text: string) {
    put({
      ...draftRef.current,
      values: { ...draftRef.current.values, [field]: text },
    })
  }

  function changePicks(picks: EmailPick[]) {
    setRefusedPicks(undefined)

    if (!samePicks(picks, draftRef.current.picks)) {
      put({ ...draftRef.current, picks })
    }
  }

  // Send asks only about an email that is complete and saved.
  async function mayAsk(): Promise<boolean> {
    if (problems.length > 0) {
      setAsked(true)
      // Once the fields are marked.
      setTimeout(() => {
        const wrong = sheetBox.current?.querySelector<HTMLElement>(
          '[aria-invalid="true"]'
        )

        ;(wrong ?? missingList.current)?.focus()
      })

      return false
    }

    return sheet.flush()
  }

  async function send() {
    const result = await sendEmailAction(projectId, id, latestSavedAt.current)

    if (
      result.status === "refused" &&
      result.message === emailMessages.changed
    ) {
      setOutdated(result.message)
    }

    return result
  }

  return (
    <PageSheet
      above={<BackLink href={emailsPath(projectId)}>Emails</BackLink>}
      title={subjectText(values.subject)}
      below={
        <span id={EMAIL_STATE_ID} tabIndex={-1} className="w-fit outline-none">
          <EmailStateChip state="draft" />
        </span>
      }
    >
      <LeaveGuard
        active={sheet.unsaved && outdated === undefined}
        flush={sheet.flush}
      />
      <div ref={sheetBox} className="@container relative flex flex-col gap-6">
        {outdated && (
          <div
            role="alert"
            className="sticky top-0 z-10 flex flex-col gap-3 border border-destructive/40 bg-popover p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm text-destructive">{outdated}</p>
            <Button
              type="button"
              variant="secondary"
              onClick={() => window.location.reload()}
            >
              Reload
            </Button>
          </div>
        )}
        <DraftBoxes>
          <div className="flex min-w-0 flex-col gap-6">
            <TableBox title="Email">
              <div className="flex flex-col gap-5 p-4">
                {emailFieldNames.map((name) => (
                  <EmailField
                    key={name}
                    name={name}
                    value={values[name]}
                    errors={marked.flatMap(({ field, message }) =>
                      field === name ? message : []
                    )}
                    onChange={(text) => change(name, text)}
                    onFocus={(isWrong) => setTyping(isWrong ? undefined : name)}
                    onBlur={() => setTyping(undefined)}
                  />
                ))}
              </div>
            </TableBox>
            <DraftPdfsBox
              files={files}
              attachable={attachable}
              error={refusedPicks}
              onChange={changePicks}
            />
          </div>
          <EmailPreview email={shown} files={files} />
        </DraftBoxes>
        <div className="flex flex-col gap-4 border-t border-foreground/20 pt-6 @2xl:flex-row @2xl:items-start @2xl:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <p role="status" className="text-sm empty:hidden">
              {sheet.footLine}
            </p>
            {may.send && problems.length > 0 && (
              <ul
                ref={missingList}
                tabIndex={-1}
                aria-label="Before it can be sent"
                className="flex list-disc flex-col gap-1 pl-5 text-sm [overflow-wrap:anywhere] outline-none"
              >
                {problems.map(({ line }) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-col gap-3 @md:flex-row @2xl:shrink-0">
            {may.delete && <DeleteDraft projectId={projectId} emailId={id} />}
            {may.send && (
              <AskFirst
                trigger={<ActionButton>Send</ActionButton>}
                title={`Send this email to ${recipientText(shown)}?`}
                consequence={[
                  `It goes to ${shown.recipientEmail}${shown.copies.length > 0 ? `, with copies to ${shown.copies.join(", ")}` : ""}.`,
                  ...(files.length > 0
                    ? [`With ${pdfCountText(files.length)} attached.`]
                    : []),
                  shown.replyLine,
                ].join(" ")}
                keep="Not yet"
                button="Send"
                busyButton="Sending…"
                variant="default"
                before={mayAsk}
                run={send}
                focusAfter={EMAIL_STATE_ID}
                readAgain
              />
            )}
          </div>
        </div>
      </div>
    </PageSheet>
  )
}

export function DeleteDraft({
  projectId,
  emailId,
}: {
  projectId: string
  emailId: string
}) {
  return (
    <AskFirst
      trigger={<ActionButton variant="outline">Delete draft</ActionButton>}
      title="Delete this draft?"
      consequence="Everything written in it is gone for good."
      keep="Keep it"
      button="Delete draft"
      busyButton="Deleting…"
      run={() => deleteEmailAction(projectId, emailId)}
      readAgain
    />
  )
}

function EmailField({
  name,
  value,
  errors,
  onChange,
  onFocus,
  onBlur,
}: {
  name: EmailFieldName
  value: string
  errors: string[]
  onChange: (text: string) => void
  onFocus: (isWrong: boolean) => void
  onBlur: () => void
}) {
  const id = useId()
  const errorId = `${id}-error`
  const isWrong = errors.length > 0
  const longText = longTexts[name]

  const control = {
    id,
    value,
    maxLength: longest[name],
    "aria-required": isRequired(name) || undefined,
    "aria-invalid": isWrong,
    "aria-describedby": isWrong ? errorId : undefined,
    onFocus: () => onFocus(isWrong),
    onBlur,
  }

  return (
    <Field data-invalid={isWrong}>
      <FieldLabel htmlFor={id} className="text-sm">
        {emailLabels[name]}
        {isRequired(name) && " *"}
      </FieldLabel>
      {longText ? (
        <Textarea
          {...control}
          className={longText}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input
          {...control}
          type={name === "recipientEmail" ? "email" : "text"}
          autoComplete="off"
          className={cn(controlClass, "text-foreground")}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {isWrong && (
        <FieldError
          id={errorId}
          className="text-sm"
          errors={errors.map((message) => ({ message }))}
        />
      )}
    </Field>
  )
}
