// Each app has its own lists: its roles, service tracks, notification kinds,
// file storages, workbooks and tiers. The engine only knows them as text (or,
// for a tier, a number). An app tells the engine its types once, so the engine's tables and
// functions are typed with the app's own values:
//
//   declare module "@imhogen/engine/register" {
//     interface Register {
//       role: Role
//       serviceTrack: ServiceTrack
//       notificationKind: NotificationKind
//       fileStorage: FileStorageName
//       workbook: Workbook
//       tier: Tier
//     }
//   }
//
// Each app does this in its db/schema/lists.ts (its database lists) and its
// server/app-definition.ts (the rest).
// Empty here on purpose: each app adds its types to it.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Register {}

type Registered<Key extends string, Fallback> =
  Register extends Record<Key, infer Value extends Fallback> ? Value : Fallback

export type AppRole = Registered<"role", string>

export type AppServiceTrack = Registered<"serviceTrack", string>

// The notifications the engine writes itself, all about an app's tools
// (notifications/raise.ts).
type EngineNotificationKind =
  | "assigned"
  | "approval_needed"
  | "signature_needed"
  | "sent_back"
  | "lock_announced"
  | "submit_announced"
  | "row_announced"
  | "tool_open"
  | "commented"
  | "comment_replied"
  | "mentioned"
  | "change_waiting"
  | "change_decided"

// An app lists only the engine's kinds its tools raise, such as Academy's three
// about comments. It adds another, in a migration, with the first tool that
// needs it: until then its database refuses it.
export type AppNotificationKind =
  Registered<"notificationKind", string> | EngineNotificationKind

// Where the bytes of a file can be kept (files/storage.ts).
export type AppFileStorage = Registered<"fileStorage", string>

export type AppWorkbook = Registered<"workbook", string>

// What a tool names for the track it is for, such as 1 for Tier_1.
export type AppTier = Registered<"tier", string | number>
