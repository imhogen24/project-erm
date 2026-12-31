import { pgEnum } from "drizzle-orm/pg-core"

// Academy's own lists of values. The shared tables in @imhogen/engine store
// them by name (role, service_track, notification_kind, file_storage); the lists, and the
// database types made from them, belong to Academy.

// The student team, the supervisor who approves each step, an observer who
// only reads, an association's mentor, who reads and comments on a project of that association,
// IMHOGEN's own staff, and its finance staff, who look after vouchers.
export const roles = [
  "PL",
  "DE",
  "AN",
  "CA",
  "TE",
  "SUP",
  // Reads, comments and helps with minutes, and never approves anything.
  "CoSupervisor",
  "Observer",
  "Mentor",
  "IMHOGEN",
  "Finance",
] as const

export type Role = (typeof roles)[number]

// Whoever holds one of these on any project is a student, and no student ever
// supervises.
export const studentRoles = [
  "PL",
  "DE",
  "AN",
  "CA",
  "TE",
] as const satisfies readonly Role[]

export const roleEnum = pgEnum("role", roles)

// The routes a project can follow: product design, process design on an
// existing line (A) or a new one (B), and applied research.
export const serviceTracks = ["AC-PD", "AC-PR-A", "AC-PR-B", "AC-RD"] as const

export type ServiceTrack = (typeof serviceTracks)[number]

export const serviceTrackEnum = pgEnum("service_track", serviceTracks)

export const notificationKinds = [
  "added_to_workspace",
  "supervisor_to_confirm",
  "supervisor_reminder",
  "supervisor_decided",
  "added_as_contact",
  "project_invited",
  // A student put on a linked project, who answers no invitation.
  "added_to_project",
  "invitation_answered",
  "calendar_proposed",
  "calendar_sent_back",
  "calendar_agreed",
  // A planned meeting was confirmed (server/meetings/confirm-meeting.ts).
  "meeting",
  "project_ready",
  "roles_changed",
  "supervision_ended",
  "route_changed",
  "leader_changed",
  "project_closed",
  "project_completed",
  // The portfolio page of a finished project (server/portfolio/): it was made, so
  // choose about your name; it was shared; it is private again.
  "portfolio_ready",
  "portfolio_shared",
  "portfolio_private",
  // A student's share of a closing fee or a plan that is split
  // (server/closing-fee/ask-shares.ts).
  "closing_fee_asked",
  // Nothing is left of the closing fee (server/closing-fee/settle-fee.ts).
  "closing_fee_paid",
  // Money of the closing fee goes back, or the fee was taken back whole
  // (server/refunds/).
  "closing_fee_refunded",
  // A plan was paid in full, and the workspace is on it (server/plans/settle-plan.ts).
  "plan_started",
  // A paid plan is about to end, has ended, or was cancelled or refunded.
  "plan_ending",
  "plan_ended",
  "plan_refunded",
  // For finance staff: a refund did not arrive (server/refunds/record-refund.ts).
  "refund_failed",
  "phase_submitted",
  "phase_sent_back",
  "phase_approved",
  "phase_change_requested",
  "phase_change_approved",
  "phase_change_rejected",
  "phase_approved_again",
  "phase_put_back",
  // An approved phase has results that can start a linked project.
  "results_ready",
  // A custom machine of a process project is finished in its own project
  // (server/linked/send-machines.ts).
  "machine_finished",
  // An earlier phase changed, and this one used the data: made, answered by the
  // team, asked again and agreed by the supervisor.
  "phase_marked",
  "phase_mark_answered",
  "phase_mark_asked_again",
  "phase_mark_agreed",
  // The thesis (server/thesis/tell-thesis.ts): a chapter handed over and decided, and a
  // point of defence feedback logged, answered, asked again and closed.
  "chapter_handed_over",
  "chapter_approved",
  "chapter_revisions",
  "feedback_logged",
  "feedback_answered",
  "feedback_asked_again",
  "feedback_closed",
  // The test plan of P6.1 (server/test-plan/tell-plan.ts): it waits for the supervisor,
  // was approved, or needs changes.
  "test_plan_waiting",
  "test_plan_approved",
  "test_plan_changes",
  "limit_changed",
  "review_minutes_changed",
  "supervisor_replaced",
  "supervisor_declined",
  // A replacement was asked for: by the team or the supervisor, for whoever
  // decides it; by the team, for the supervisor.
  "replacement_asked",
  "supervisor_asked_to_stop",
  "replacement_refused",
  // What the hourly job reminds of (server/supervisors/follow-up-waits.ts): a
  // phase that waits, and a team that may ask for a replacement; a replacement for
  // whoever decides it; the chosen person's invitation, and that they did not
  // answer.
  "phase_reminder",
  "supervisor_silent",
  "replacement_reminder",
  "replacement_moved",
  "invitation_reminder",
  "replacement_unanswered",
  // Meeting minutes that are final (server/minutes/tell-minutes.ts).
  "minutes_to_approve",
  "minutes_tasks",
  "minutes_final",
  "minutes_approved",
  "minutes_corrected",
  // An official email went out (server/project-emails/send-email.ts).
  "email_sent",
  // Words from somebody's feedback about Academy are public now
  // (server/app-feedback/publish-quote.ts).
  "quote_published",
  // The engine's own, about a comment on a screen
  // (packages/engine/src/notifications/raise.ts).
  "commented",
  "comment_replied",
  "mentioned",
] as const

export type NotificationKind = (typeof notificationKinds)[number]

export const notificationKindEnum = pgEnum(
  "notification_kind",
  notificationKinds
)

// Where a file's bytes are kept, one for each of `storages` in
// server/app-definition.ts. `seed` is the sample files shipped with the app in
// public/seed-files, so a seeded record can hold an upload without a storage
// being reached. `r2` is Cloudflare R2, or the disk that stands in for it.
// `uploadthing` is no longer used. It stays because old development databases may hold
// it, and taking a value out rebuilds the type.
export const fileStorages = ["uploadthing", "seed", "r2"] as const

// Without the retired one, so no code can write it.
export type FileStorageName = Exclude<
  (typeof fileStorages)[number],
  "uploadthing"
>

export const fileStorageEnum = pgEnum("file_storage", fileStorages)

// Tells the engine Academy's types, so its tables and functions use them.
declare module "@imhogen/engine/register" {
  interface Register {
    role: Role
    serviceTrack: ServiceTrack
    notificationKind: NotificationKind
    fileStorage: FileStorageName
  }
}
