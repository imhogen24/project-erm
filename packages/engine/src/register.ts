// Each app has its own lists: its roles, service tracks, notification kinds,
// workbooks and tiers. The engine only knows them as text (or, for a tier, a
// number). An app tells the engine its types once, so the engine's tables and
// functions are typed with the app's own values:
//
//   declare module "@imhogen/engine/register" {
//     interface Register {
//       role: Role
//       serviceTrack: ServiceTrack
//       notificationKind: NotificationKind
//       workbook: Workbook
//       tier: Tier
//     }
//   }
//
// The ERM does this in apps/erm/db/schema/lists.ts (its database lists) and
// apps/erm/server/app-definition.ts (the rest).
// Empty here on purpose: each app adds its types to it.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Register {}

type Registered<Key extends string, Fallback> =
  Register extends Record<Key, infer Value extends Fallback> ? Value : Fallback

export type AppRole = Registered<"role", string>

export type AppServiceTrack = Registered<"serviceTrack", string>

export type AppNotificationKind = Registered<"notificationKind", string>

export type AppWorkbook = Registered<"workbook", string>

// What a tool names for the track it is for, such as 1 for Tier_1.
export type AppTier = Registered<"tier", string | number>
