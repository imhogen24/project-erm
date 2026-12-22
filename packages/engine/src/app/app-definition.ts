import { EngineError } from "../errors/engine-error"
import type { Sequence } from "../numbering/sequences"
import type {
  AppRole,
  AppServiceTrack,
  AppTier,
  AppWorkbook,
} from "../register"

// What makes an app itself, as the engine reads it. Each app writes one and
// loads it with `defineApp` before it defines a tool or runs a check: the
// ERM's is apps/erm/server/app-definition.ts.
export type AppDefinition = {
  // Every role a person can hold, in the order screens list them.
  roles: readonly AppRole[]
  // The service tracks a project can follow.
  tracks: readonly AppServiceTrack[]
  // What a tool names for each track it is for, such as 1 for Tier_1.
  tierOf: Readonly<Record<AppServiceTrack, AppTier>>
  // The workbooks a tool can belong to, in order.
  workbooks: readonly AppWorkbook[]
  // The running numbers a document field can be issued from.
  sequences: Readonly<Record<string, Sequence>>
  // The columns each track's request form holds, so a field that copies an
  // answer from the request names one that exists.
  requestColumns: Readonly<Record<AppServiceTrack, readonly string[]>>
}

let current: AppDefinition | undefined

export function defineApp(app: AppDefinition): void {
  current = app
}

export function getApp(): AppDefinition {
  if (!current) {
    throw new EngineError(
      "INVALID_STATE",
      "No app is defined: import the app's own definition before the engine's tools"
    )
  }

  return current
}

export function isAppRole(value: unknown): value is AppRole {
  return getApp().roles.some((role) => role === value)
}

export function isAppTrack(value: unknown): value is AppServiceTrack {
  return getApp().tracks.some((track) => track === value)
}

export function isAppTier(value: unknown): value is AppTier {
  return Object.values<AppTier>(getApp().tierOf).some((tier) => tier === value)
}

export function isAppWorkbook(value: unknown): value is AppWorkbook {
  return getApp().workbooks.some((workbook) => workbook === value)
}
