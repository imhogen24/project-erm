// Each app has its own lists of values that the shared tables store: its
// roles, its service tracks and its notification kinds. The engine only knows
// they are text. An app tells the engine its types once, so the engine's
// tables and functions are typed with the app's own values:
//
//   declare module "@imhogen/engine/register" {
//     interface Register {
//       role: Role
//       serviceTrack: ServiceTrack
//       notificationKind: NotificationKind
//     }
//   }
//
// The ERM does this in apps/erm/db/schema/lists.ts.
// Empty here on purpose: each app adds its types to it.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Register {}

type Registered<Key extends string> =
  Register extends Record<Key, infer Value extends string> ? Value : string

export type AppRole = Registered<"role">

export type AppServiceTrack = Registered<"serviceTrack">

export type AppNotificationKind = Registered<"notificationKind">
