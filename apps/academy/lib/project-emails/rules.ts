import { shownDay } from "@imhogen/engine/fields/shown-day"
import { fillText, placeholdersIn } from "@imhogen/engine/tools/placeholders"
import { z } from "zod"

import {
  emailTemplateKeys,
  type ProjectEmailState,
} from "@/db/project-email-lists"
import type { TeamKind } from "@/db/supervisor-lists"
import { emailField } from "@/lib/supervisor-fields"

import { appMarkers, emailMarkers, type AppMarker } from "./templates"

// What the official emails of a project work out, with nothing of a database. The draft,
// its preview and the server all read it here.

export const MOST_COPIES = 5

export const MOST_EMAILS_A_DAY = 10

// How many copies the page remembers to have sent while no save is answered. Older ones
// were replaced by them.
export const MOST_UNANSWERED = 10

const MINUTE = 60_000

// After this an email that is still Sending was cut off.
export const CUT_OFF_AFTER = 10 * MINUTE

// The provider forgets a key after this, so a repeat would go out twice.
export const TRY_AGAIN_FOR = 24 * 60 * MINUTE

export const emailMessages = {
  noTemplate: "Choose a template.",
  required: "Required",
  wrongAddress: "Enter a full email address.",
  tooManyCopies: `At most ${MOST_COPIES} copies.`,
  noSupervisor:
    "Emails can be sent once the project has a confirmed supervisor.",
  tooManyToday: `You have sent ${MOST_EMAILS_A_DAY} emails today. Try again tomorrow.`,
  changed: "Someone else changed this email. Reload to see it.",
  noDraft: "This email was sent already.",
  onlyLeader: "Only the Project Lead can send emails.",
  onlyTeam: "Only the team can do this.",
  isSending: "This email is being sent. Reload in a few minutes.",
  tooLate: "An email can be tried again for 24 hours only.",
  notSent: "It was not sent.",
  notSentAgain: "It was not sent this time either. Try again later.",
  createdOtherwise:
    "This email was created already, with another template. Close this and find it in Drafts.",
} as const

// ── The fields ──────────────────────────────────────────────────────────────────

export const longest = {
  recipientName: 120,
  organisation: 160,
  recipientEmail: 320,
  copiesTo: 2000,
  subject: 200,
  message: 10_000,
} as const

export type EmailFieldName = keyof typeof longest

export type EmailValues = Record<EmailFieldName, string>

export const emailFieldNames = [
  "recipientName",
  "organisation",
  "recipientEmail",
  "copiesTo",
  "subject",
  "message",
] as const satisfies readonly EmailFieldName[]

export const emailLabels: Record<EmailFieldName, string> = {
  recipientName: "Recipient name",
  organisation: "Organisation",
  recipientEmail: "Email",
  copiesTo: "Copies to",
  subject: "Subject",
  message: "Message",
}

// A database keeps no NUL, and a line ends in one character everywhere.
const typedText = (max: number) =>
  z
    .string()
    .transform((text) =>
      text.replaceAll("\u0000", "").replaceAll(/\r\n?/g, "\n")
    )
    .pipe(z.string().max(max, `Use at most ${max} characters.`))

const oneLine = (max: number) =>
  z
    .string()
    .transform((text) => text.replaceAll(/\s*[\r\n]+\s*/g, " "))
    .pipe(typedText(max))

// A draft may be incomplete, so nothing is asked for here (problemsOf).
export const emailValues = z.strictObject({
  recipientName: oneLine(longest.recipientName),
  organisation: oneLine(longest.organisation),
  recipientEmail: oneLine(longest.recipientEmail),
  copiesTo: typedText(longest.copiesTo),
  subject: oneLine(longest.subject),
  message: typedText(longest.message),
})

// The template that was picked, if it is one.
export const templateOf = (key: string) =>
  emailTemplateKeys.find((template) => template === key)

export const newEmailFields = z.object({
  template: z
    .string(emailMessages.noTemplate)
    .refine((key) => templateOf(key) !== undefined, emailMessages.noTemplate),
})

// ── What the app fills in ───────────────────────────────────────────────────────

export type EmailFacts = {
  projectTitle: string
  requestId: string
  // Only the leader sends, so this is the leader of now.
  senderName: string
  replyTo: string
  // What [Our team] says.
  ourTeam: string
}

// `group` is the department's, association's or typed name as the app shows it.
export const ourTeamText = (kind: TeamKind, group: string) =>
  kind === "independent"
    ? "an independent student project team"
    : `a student project team${group.trim() ? ` from ${group.trim()}` : ""}`

const fillsOf = (
  facts: Pick<EmailFacts, "projectTitle" | "senderName" | "ourTeam">,
  recipientName: string
): Record<AppMarker, string> => ({
  "Recipient name": recipientName,
  "Our team": facts.ourTeam,
  "Project title": facts.projectTitle,
  "Sender name": facts.senderName,
})

export const senderLine = ({
  senderName,
  projectTitle,
  requestId,
}: Pick<EmailFacts, "senderName" | "projectTitle" | "requestId">) =>
  `Sent by ${senderName} for the student project ${projectTitle} (${requestId}) with IMHOGEN Academy.`

export const replyLine = (replyTo: string) => `Replies go to ${replyTo}.`

// ── Copies ──────────────────────────────────────────────────────────────────────

const isAddress = (text: string) => emailField.safeParse(text).success

const addressOf = (text: string) => text.trim().toLowerCase()

type Copies = {
  copies: string[]
  // Numbered as they are typed.
  wrongLines: number[]
}

// One address on each line.
export function copiesOf(typed: string, recipient: string): Copies {
  const lines = typed.split("\n").map(addressOf)

  return {
    copies: [...new Set(lines)].filter(
      (line) => line !== "" && line !== addressOf(recipient)
    ),
    wrongLines: lines.flatMap((line, index) =>
      line === "" || isAddress(line) ? [] : index + 1
    ),
  }
}

// ── What is still missing ───────────────────────────────────────────────────────

export type EmailProblem = {
  // None for what no field can put right.
  field?: EmailFieldName
  // Under the field.
  message: string
  // Beside Send, where nothing else names the field.
  line: string
}

const needed = [
  "recipientName",
  "recipientEmail",
  "subject",
  "message",
] as const satisfies readonly EmailFieldName[]

const appFills = (name: string) => appMarkers.some((marker) => marker === name)

// The markers of the list that nobody has replaced, each once, in their order. An empty
// recipient's name is said at its own field.
export const markersLeft = (text: string) =>
  [...new Set(placeholdersIn(text))].filter(
    (name) => emailMarkers.has(name) && !appFills(name)
  )

// A wrong address, which shows as soon as its field is left.
export function addressProblems({
  recipientEmail,
  copiesTo,
}: Pick<EmailValues, "recipientEmail" | "copiesTo">): EmailProblem[] {
  const { copies, wrongLines } = copiesOf(copiesTo, recipientEmail)

  const said = (field: EmailFieldName, message: string): EmailProblem => ({
    field,
    message,
    line: message,
  })

  return [
    ...(recipientEmail.trim() !== "" && !isAddress(recipientEmail)
      ? [said("recipientEmail", emailMessages.wrongAddress)]
      : []),
    ...wrongLines.map((line) =>
      said("copiesTo", `Line ${line} is not a full email address.`)
    ),
    ...(copies.length > MOST_COPIES
      ? [said("copiesTo", emailMessages.tooManyCopies)]
      : []),
  ]
}

// Everything that stops an email from being sent as it is typed, in the order of the
// fields.
export function problemsOf(values: EmailValues): EmailProblem[] {
  const all: EmailProblem[] = [
    ...needed.flatMap((field) =>
      values[field].trim() === ""
        ? {
            field,
            message: emailMessages.required,
            line: `${emailLabels[field]} is required.`,
          }
        : []
    ),
    ...addressProblems(values),
    ...(["subject", "message"] as const).flatMap((field) =>
      markersLeft(values[field]).map((marker) => {
        const text = `Replace [${marker}] in the ${field}.`

        return { field, message: text, line: text }
      })
    ),
  ]

  const place = ({ field }: EmailProblem) =>
    field === undefined ? -1 : emailFieldNames.indexOf(field)

  return all.toSorted((one, other) => place(one) - place(other))
}

// ── What goes out ───────────────────────────────────────────────────────────────

export type EmailShown = {
  recipientName: string
  organisation: string
  recipientEmail: string
  copies: string[]
  replyTo: string
  subject: string
  message: string
  senderLine: string
  replyLine: string
}

// The email as the recipient gets it. The preview shows it as it is typed, and the server
// stores the same as it is sent.
export function composedOf(values: EmailValues, facts: EmailFacts): EmailShown {
  const recipientName = values.recipientName.trim()
  const fills = fillsOf(facts, recipientName)

  return {
    recipientName,
    organisation: values.organisation.trim(),
    recipientEmail: addressOf(values.recipientEmail),
    copies: copiesOf(values.copiesTo, values.recipientEmail).copies,
    replyTo: facts.replyTo,
    subject: fillText(values.subject.trim(), fills),
    message: fillText(values.message, fills),
    senderLine: senderLine(facts),
    replyLine: replyLine(facts.replyTo),
  }
}

// ── The state ───────────────────────────────────────────────────────────────────

type Tried = {
  state: ProjectEmailState
  firstTriedAt: Date | null
  lastTriedAt: Date | null
}

export const isCutOff = ({ state, lastTriedAt }: Tried, now: Date) =>
  state === "sending" &&
  now.getTime() - (lastTriedAt?.getTime() ?? 0) > CUT_OFF_AFTER

// One that was cut off counts as Not sent.
export const stateNow = (email: Tried, now: Date): ProjectEmailState =>
  isCutOff(email, now) ? "not_sent" : email.state

export const isInTime = (
  { firstTriedAt }: Pick<Tried, "firstTriedAt">,
  now: Date
) =>
  firstTriedAt !== null &&
  now.getTime() - firstTriedAt.getTime() < TRY_AGAIN_FOR

export const stateNames: Record<ProjectEmailState, string> = {
  draft: "Draft",
  sending: "Sending",
  not_sent: "Not sent",
  sent: "Sent",
}

// ── How it is shown ─────────────────────────────────────────────────────────────

export const NO_SUBJECT = "No subject"

export const subjectText = (subject: string) => subject.trim() || NO_SUBJECT

// "Mr. Kwame Boakye, Boakye Metal Works", or "-".
export const recipientText = ({
  recipientName,
  organisation,
}: Pick<EmailValues, "recipientName" | "organisation">) =>
  [recipientName, organisation]
    .flatMap((text) => text.trim() || [])
    .join(", ") || "-"

// "12 Jan 2027, 10:42", in UTC, which is Ghana's time.
export function momentText(at: Date): string {
  const [day, time] = at.toISOString().split("T")

  return `${shownDay(day!)}, ${time!.slice(0, 5)}`
}
