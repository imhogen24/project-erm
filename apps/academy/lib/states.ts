import type { ToolState } from "@imhogen/engine/projects/projects"
import { stateLabel } from "@imhogen/ui/components/state-badge"

import type { MinutesState } from "@/db/minutes-lists"
import type { ProjectEmailState } from "@/db/project-email-lists"
import type { CalendarStatus, InvitationStatus } from "@/db/project-lists"
import type { AppFeedbackState, QuoteState } from "@/lib/app-feedback"
import type { ClosingFeeState } from "@/lib/closing-payment"
import type { ShareState } from "@/lib/closing-shares"
import type { FinanceState } from "@/lib/finance-payments"
import type { ResultStatus } from "@/lib/linked-rows"
import type { InvitationState } from "@/lib/meetings/invitation-state"
import type { MeetingStatus } from "@/lib/meetings/meeting"
import { minutesStateNames } from "@/lib/minutes/words"
import type { TestPlanState } from "@/lib/test-plan"
import type { FeedbackStatus } from "@/lib/thesis-feedback"
import type { ChapterStatus, SupervisorReview } from "@/lib/thesis-review"
import type { ShownResult } from "@/lib/portfolio"
import type { VoucherState } from "@/lib/vouchers"
import type { RefundState } from "@/db/closing-lists"
import type { itemStatuses, SignOff } from "@/db/minutes-lists"

import { THESIS_ONLY } from "@/lib/phase-results"
import { markStatusNames, type MarkStatus } from "@/lib/phase-marks"
import { phaseStateNames, type ShownPhaseState } from "@/lib/phase-state"
import { projectStateNames, type ProjectState } from "@/lib/project-state"

// Every ring there is, each with the one sentence it says. They are told apart by their
// form alone (components/look/state.tsx). A state that is new takes the ring whose sentence
// fits, never a ring of its own.
export const ringSentences = {
  not_open: "Nobody can work on it yet",
  not_started: "Open, and nobody began",
  open: "Open, and somebody works on it",
  waiting: "Done, and waits for somebody else",
  sent_back: "Must be put right",
  failed: "Failed, or was refused",
  approved: "In order",
  locked: "Cannot be changed",
  skipped: "Over, without being done",
  nobody: "A place nobody has yet",
} as const

export type Ring = keyof typeof ringSentences

// SAFETY: the keys of `ringSentences` are Ring, which is made of them.
export const rings = Object.keys(ringSentences) as Ring[]

type Shown = { ring: Ring; word: string }

const phase = {
  not_open: "not_open",
  open: "open",
  open_for_change: "open",
  sent_back: "sent_back",
  in_review: "waiting",
  approved: "approved",
  approved_thesis_only: "approved",
  skipped: "skipped",
} as const satisfies Record<ShownPhaseState, Ring>

const screen = {
  notStarted: "not_started",
  draft: "open",
  submitted: "waiting",
  approved: "approved",
  locked: "locked",
} as const satisfies Record<ToolState, Ring>

const project = {
  setting_up: "open",
  ready: "open",
  completed: "approved",
  closed: "skipped",
} as const satisfies Record<ProjectState, Ring>

const mark = {
  to_check: "open",
  checked: "approved",
  waiting: "waiting",
  closed: "approved",
} as const satisfies Record<MarkStatus, Ring>

const meetingMinutes = {
  draft: "open",
  finalized: "waiting",
  approved: "approved",
} as const satisfies Record<MinutesState, Ring>

const withWords = <State extends string>(
  ringOf: Record<State, Ring>,
  wordOf: (state: State) => string
) => {
  // SAFETY: the keys of a record of State are State.
  const all = Object.keys(ringOf) as State[]

  const shown = Object.fromEntries(
    all.map((state) => [state, { ring: ringOf[state], word: wordOf(state) }])
  )

  // SAFETY: every key of `ringOf` was just given its ring and word.
  return shown as Record<State, Shown>
}

// Which state has which ring and which word, once for all of Academy. A new state of a
// phase, a screen, a project or a mark fails the type check here until it has a ring.
export const states = {
  phase: withWords(phase, (state) => phaseStateNames[state]),
  screen: withWords(screen, stateLabel),
  project: withWords(project, (state) => projectStateNames[state]),
  // How a phase ended, as the public page of a project says it.
  result: {
    approved: { ring: "approved", word: "Approved" },
    thesis_only: { ring: "approved", word: THESIS_ONLY },
    skipped: { ring: "skipped", word: phaseStateNames.skipped },
  } satisfies Record<ShownResult, Shown>,
  // Data that changed under a later phase.
  mark: withWords(mark, (state) => markStatusNames[state]),
  // A part of the set-up.
  setup: {
    to_do: { ring: "not_started", word: "To do" },
    done: { ring: "approved", word: "Done" },
  },
  check: {
    passed: { ring: "approved", word: "Passed" },
    // Before the supervisor looks, or while its screens wait to be started, nobody did
    // anything wrong yet.
    not_yet: { ring: "open", word: "Failed" },
    failed: { ring: "failed", word: "Failed" },
    unchecked: { ring: "not_open", word: "-" },
  },
  // A signature the work outgrew has the ring of what must be done about it.
  signature: {
    pending: { ring: "waiting", word: "Pending" },
    approved: { ring: "approved", word: "Approved" },
    revision: { ring: "sent_back", word: "Revision Required" },
    changed: { ring: "sent_back", word: "Changed since signed" },
    // A role nobody holds.
    nobody: { ring: "nobody", word: "Pending" },
  },
  review: {
    approved: { ring: "approved", word: "Approved" },
    sent_back: { ring: "sent_back", word: "Sent back" },
    put_back: { ring: "skipped", word: "Version put back" },
  },
  // What a supervisor decided last, of phases and of requests to change one.
  decision: {
    approved: { ring: "approved", word: "Approved" },
    sent_back: { ring: "sent_back", word: "Sent back" },
    thesis_only: { ring: "approved", word: THESIS_ONLY },
    change_approved: { ring: "approved", word: "Change approved" },
    change_rejected: { ring: "failed", word: "Change rejected" },
  },
  // A request to change an approved phase.
  change: {
    waiting: { ring: "waiting", word: "Waiting" },
    approved: { ring: "approved", word: "Approved" },
    rejected: { ring: "failed", word: "Rejected" },
    withdrawn: { ring: "skipped", word: "Withdrawn" },
  },
  minutes: {
    ready: { ring: "approved", word: "Ready" },
    missing: { ring: "failed", word: "Missing" },
  },
  release: {
    pending: { ring: "waiting", word: "Pending" },
    issued: { ring: "approved", word: "Issued" },
  },
  meeting_minutes: withWords(
    meetingMinutes,
    (state) => minutesStateNames[state]
  ),
  calendar: {
    draft: { ring: "open", word: "Draft" },
    proposed: { ring: "waiting", word: "Waiting for the supervisor" },
    sent_back: { ring: "sent_back", word: "Sent back" },
    agreed: { ring: "approved", word: "Agreed" },
    replaced: { ring: "skipped", word: "Replaced" },
  } satisfies Record<CalendarStatus, Shown>,
  meeting: {
    planned: { ring: "open", word: "Planned" },
    not_confirmed: { ring: "open", word: "Not confirmed" },
    confirmed: { ring: "approved", word: "Confirmed" },
    took_place: { ring: "approved", word: "Took place" },
    cancelled: { ring: "skipped", word: "Cancelled" },
  } satisfies Record<MeetingStatus, Shown>,
  // How the invitation of one person to a meeting went.
  meeting_invitation: {
    sent: { ring: "approved", word: "Sent" },
    sending: { ring: "waiting", word: "Sending" },
    not_sent: { ring: "failed", word: "Not sent" },
  } satisfies Record<InvitationState, Shown>,
  // A task of the minutes.
  task: {
    Open: { ring: "open", word: "Open" },
    "In progress": { ring: "open", word: "In progress" },
    Resolved: { ring: "approved", word: "Resolved" },
  } satisfies Record<(typeof itemStatuses)[number], Shown>,
  email: {
    draft: { ring: "open", word: "Draft" },
    sending: { ring: "waiting", word: "Sending" },
    not_sent: { ring: "failed", word: "Not sent" },
    sent: { ring: "approved", word: "Sent" },
  } satisfies Record<ProjectEmailState, Shown>,
  // An invitation to a project.
  invitation: {
    pending: { ring: "waiting", word: "Pending" },
    accepted: { ring: "approved", word: "Accepted" },
    declined: { ring: "failed", word: "Declined" },
    withdrawn: { ring: "skipped", word: "Withdrawn" },
  } satisfies Record<InvitationStatus, Shown>,
  // Whether a supervisor may supervise, and what became of the wish for another.
  supervisor: {
    waiting_department: {
      ring: "waiting",
      word: "Waiting for the department contact",
    },
    waiting_association: {
      ring: "waiting",
      word: "Waiting for the association contact",
    },
    waiting_imhogen: { ring: "waiting", word: "Waiting for IMHOGEN" },
    confirmed: { ring: "approved", word: "Confirmed" },
    not_confirmed: { ring: "failed", word: "Not confirmed" },
    refused: { ring: "failed", word: "Refused" },
    in_place: { ring: "approved", word: "In place" },
    // Chosen, and has not answered yet.
    chosen: { ring: "waiting", word: "Waiting" },
    // Who was chosen declined, cannot supervise or never answered.
    lost: { ring: "failed", word: "Declined" },
    replacement_asked: { ring: "waiting", word: "Replacement asked" },
    replaced: { ring: "approved", word: "Replaced" },
    not_replaced: { ring: "failed", word: "Not replaced" },
  },
  // A place in a team that nobody has.
  place: { free: { ring: "nobody", word: "Nobody yet" } },
  chapter: {
    not_started: { ring: "not_started", word: "Not started" },
    drafting: { ring: "open", word: "Drafting" },
    ready: { ring: "approved", word: "Ready" },
    left_out: { ring: "skipped", word: "Left out" },
  } satisfies Record<ChapterStatus, Shown>,
  // What the supervisor says of a chapter that was handed over.
  chapter_review: {
    waiting: { ring: "waiting", word: "Waiting for the supervisor" },
    revisions: { ring: "sent_back", word: "Revisions needed" },
    approved: { ring: "approved", word: "Approved" },
    changed: { ring: "sent_back", word: "Changed since approved" },
  } satisfies Record<SupervisorReview, Shown>,
  // A point of defence feedback. Closed, it was settled, unlike a project that is.
  feedback: {
    open: { ring: "open", word: "Open" },
    answered: { ring: "waiting", word: "Answered" },
    asked_again: { ring: "open", word: "Asked again" },
    closed: { ring: "approved", word: "Closed" },
  } satisfies Record<FeedbackStatus, Shown>,
  // What somebody said of Academy itself, as IMHOGEN's staff see it.
  app_feedback: {
    new: { ring: "not_started", word: "New" },
    reviewed: { ring: "approved", word: "Reviewed" },
    published: { ring: "approved", word: "Published" },
  } satisfies Record<AppFeedbackState, Shown>,
  // Whether the public may read words of it, as its writer sees it.
  quote: {
    none: { ring: "not_open", word: "Not a quote" },
    allowed: { ring: "waiting", word: "Allowed, not published" },
    published: { ring: "approved", word: "Published" },
  } satisfies Record<QuoteState, Shown>,
  test_plan: {
    not_asked: { ring: "open", word: "Not approved yet" },
    waiting: { ring: "waiting", word: "Waits for the supervisor" },
    changes: { ring: "sent_back", word: "Changes asked" },
    approved: { ring: "approved", word: "Approved" },
    changed: { ring: "sent_back", word: "Changed after approval" },
  } satisfies Record<TestPlanState, Shown>,
  closing_fee: {
    not_paid: { ring: "open", word: "Not paid" },
    part_paid: { ring: "open", word: "Part paid" },
    paid: { ring: "approved", word: "Paid" },
    nothing: { ring: "skipped", word: "Nothing to pay" },
    refunded: { ring: "skipped", word: "Refunded" },
  } satisfies Record<ClosingFeeState, Shown>,
  // The payment of a project or a plan, as finance sees it.
  payment: {
    not_paid: { ring: "open", word: "Not paid" },
    part_paid: { ring: "open", word: "Part paid" },
    paid: { ring: "approved", word: "Paid" },
    refunded: { ring: "skipped", word: "Refunded" },
    ended: { ring: "skipped", word: "Ended" },
  } satisfies Record<FinanceState, Shown>,
  // What one student pays of a fee.
  share: {
    paid: { ring: "approved", word: "Paid" },
    waiting: { ring: "waiting", word: "Waiting" },
    checking: { ring: "waiting", word: "Checking" },
  } satisfies Record<ShareState, Shown>,
  // Money on its way back.
  refund: {
    on_its_way: { ring: "waiting", word: "On its way" },
    refunded: { ring: "approved", word: "Refunded" },
    failed: { ring: "failed", word: "Failed" },
    by_hand: { ring: "approved", word: "Paid back by hand" },
  } satisfies Record<RefundState, Shown>,
  voucher: {
    active: { ring: "open", word: "Active" },
    expired: { ring: "skipped", word: "Expired" },
    stopped: { ring: "skipped", word: "Stopped" },
    used_up: { ring: "skipped", word: "Used up" },
  } satisfies Record<VoucherState, Shown>,
  // A result that can start a project.
  linked: {
    waiting: { ring: "waiting", word: "Waiting" },
    started: { ring: "open", word: "Started" },
    finished: { ring: "approved", word: "Finished" },
  } satisfies Record<ResultStatus, Shown>,
  // Whether the results of a phase can start projects. A bad result has to be put right first.
  linking: { blocked: { ring: "sent_back", word: "Blocked" } },
  // What an email can carry of the project, in the words of whoever gets it: a locked screen
  // is an approved one. A file somebody put in has no state.
  pdf: {
    draft: { ring: "open", word: "Draft" },
    in_review: { ring: "waiting", word: "In review" },
    finalized: { ring: "waiting", word: minutesStateNames.finalized },
    approved: { ring: "approved", word: "Approved" },
  },
} as const satisfies Record<string, Record<string, Shown>>

export type StateKind = keyof typeof states

export type StateOf<Kind extends StateKind> = keyof (typeof states)[Kind] &
  string

export const shownStateOf = <Kind extends StateKind>(
  kind: Kind,
  is: StateOf<Kind>
): Shown =>
  // SAFETY: `is` is a key of this kind, and `states` satisfies Shown for each.
  (states[kind] as Record<string, Shown>)[is]!

// Of a task in a list that changes it.
export const taskRing = (status: StateOf<"task">): Ring =>
  states.task[status].ring

const signatures = {
  Pending: "pending",
  Approved: "approved",
  "Revision Required": "revision",
  "Revision Req": "revision",
} as const satisfies Record<SignOff | "Revision Required", StateOf<"signature">>

// What somebody said of the work they sign, in the words a phase and the minutes keep it in.
export const signatureOf = (said: keyof typeof signatures) => signatures[said]

// Of a sign-off in a list that changes it.
export const signatureRing = (said: keyof typeof signatures): Ring =>
  states.signature[signatureOf(said)].ring

export const wordOf = <Kind extends StateKind>(kind: Kind, is: StateOf<Kind>) =>
  shownStateOf(kind, is).word
