import { customType } from "drizzle-orm/pg-core"

import type {
  AppFileStorage,
  AppNotificationKind,
  AppRole,
  AppServiceTrack,
} from "../../register"

// A column that holds one of the app's own values. The database type is the
// app's own list of that name (each app's schema defines it with pgEnum and
// its migrations create it), so the engine names the type without knowing its
// values. drizzle-kit reads such a column as the app's list and sees no change.
//
// Adding a value to a list is an ordinary migration. Removing one makes
// drizzle-kit rebuild the type, and it may leave out these columns when it
// converts the columns that use it: check that migration by hand and convert
// every column of that type.
const appList = <Value extends string>(dataType: string) =>
  customType<{ data: Value; driverData: string }>({ dataType: () => dataType })

export const roleColumn = appList<AppRole>("role")

export const serviceTrackColumn = appList<AppServiceTrack>("service_track")

export const notificationKindColumn =
  appList<AppNotificationKind>("notification_kind")

export const fileStorageColumn = appList<AppFileStorage>("file_storage")
