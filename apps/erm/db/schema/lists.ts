import { pgEnum } from "drizzle-orm/pg-core"

// The ERM's own lists of values. The shared tables in @imhogen/engine store
// them by name (role, service_track, notification_kind, file_storage); the lists, and the
// database types made from them, belong to the ERM.

// The 19 roles.
export const roles = [
  "Client",
  "OM",
  "PM",
  "LE",
  "AE",
  "LD",
  "FO",
  "CA",
  "HE",
  "PO",
  "IO",
  "WS",
  "T",
  "QA",
  "LFE",
  "LO",
  "CR",
  "IT/Admin",
  "MKT",
] as const

export type Role = (typeof roles)[number]

export const roleEnum = pgEnum("role", roles)

export const serviceTracks = ["Tier_1", "Tier_3"] as const

export type ServiceTrack = (typeof serviceTracks)[number]

export const serviceTrackEnum = pgEnum("service_track", serviceTracks)

export const notificationKinds = [
  "new_request",
  "assigned",
  "approval_needed",
  "tool_open",
  "change_waiting",
  "change_decided",
  "email_bounced",
  "client_slots_ready",
  "client_brief_ready",
  "client_responded",
  "intake_failed",
  "email_unconfirmed",
  // An approver sent a submitted record back to its writer.
  "sent_back",
  // Someone on the team commented on a tool, or replied to a comment.
  "commented",
  "comment_replied",
  // The client sent D1.1 again after a change request was approved.
  "client_changed",
  // A record signed in turn waits for this person's signature.
  "signature_needed",
  // The client was reminded about a contract they have not answered yet.
  "follow_up_sent",
  // A contract sent for signature is still not fully signed after 7 days.
  "signature_overdue",
  // A milestone's D3.7 check is open: the FO is reminded to check the bank.
  "bank_check_due",
  // A locked record told the people it names what it decided, such as
  // D3.10's next phase may start.
  "lock_announced",
  // A submitted record told the people it names what it reports, such as
  // D8.1's breakdown that held up the shift.
  "submit_announced",
  // A saved draft told the people it names of a row they must hear of, such
  // as D11.2's point that arrived damaged.
  "row_announced",
  "audit_due",
  // D12.5 set a 6-month reminder to pitch the maintenance package.
  "maintenance_pitch_due",
] as const

export type NotificationKind = (typeof notificationKinds)[number]

export const notificationKindEnum = pgEnum(
  "notification_kind",
  notificationKinds
)

// Where a file's bytes are kept, one for each of `storages` in
// server/app-definition.ts. `seed` is the sample files shipped with the app in
// public/seed-files, so a seeded record can hold an upload without a storage
// being reached.
export const fileStorages = ["uploadthing", "seed"] as const

export type FileStorageName = (typeof fileStorages)[number]

export const fileStorageEnum = pgEnum("file_storage", fileStorages)

// Tells the engine the ERM's types, so its tables and functions use them.
declare module "@imhogen/engine/register" {
  interface Register {
    role: Role
    serviceTrack: ServiceTrack
    notificationKind: NotificationKind
    fileStorage: FileStorageName
  }
}
