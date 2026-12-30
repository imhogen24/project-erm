import type { Database } from "../db"
import { EngineError } from "../errors/engine-error"
import type { Storages } from "../files/storage"
import type { Sequence } from "../numbering/sequences"
import type { AccessMatrix } from "../permissions/permissions"
import type {
  AppFileStorage,
  AppRole,
  AppServiceTrack,
  AppTier,
  AppWorkbook,
} from "../register"
import type { WorkbookMap } from "../workflow/map"

// What makes an app itself, as the engine reads it. Each app writes one and
// loads it with `defineApp` before it defines a tool or runs a check: the
// ERM's is apps/erm/server/app-definition.ts.
export type AppDefinition = {
  // Every role a person can hold, in the order screens list them.
  roles: readonly AppRole[]
  // Each role's name in full, as screens show it, such as the ERM's Project
  // Manager for PM. A role with none shows as itself.
  roleTitles: ReadonlyMap<AppRole, string>
  // The role of the people the app serves from outside, such as the ERM's
  // Client: team notifications leave them out, and they see only what is
  // shown to clients. An app with no outside client leaves it out, and nobody
  // is then treated as one.
  clientRole?: AppRole
  // The department of each role, shown beside whoever prepared or checked a
  // tool (document-control/document-control.ts). A role left out has none.
  departments?: ReadonlyMap<AppRole, string>
  // The role named as a tool's checker until it is approved, wherever that role
  // may approve it, such as the ERM's PM. Left out, the one holder of the
  // approving role is named.
  checker?: AppRole
  // The service tracks a project can follow.
  tracks: readonly AppServiceTrack[]
  // What a tool names for each track it is for, such as 1 for Tier_1.
  tierOf: Readonly<Record<AppServiceTrack, AppTier>>
  // The workbooks a tool can belong to, in order.
  workbooks: readonly AppWorkbook[]
  // A tool's ID as people see it, such as "P1.1" for Academy's 02A-P1.1. Left
  // out, the ID itself is shown, as in the ERM.
  shownToolId?: (toolId: string) => string
  // The running numbers a document field can be issued from.
  sequences: Readonly<Record<string, Sequence>>
  // The columns each track's request form holds, so a field that copies an
  // answer from the request names one that exists.
  requestColumns: Readonly<Record<AppServiceTrack, readonly string[]>>
  // The currency code amounts are written in, in messages the server
  // writes, such as the ERM's "GHS" in "GHS 250,000.00".
  currency: string
  // Where the app keeps its files, by the names of its own list
  // (files/storage.ts). Asked each time a file is opened or stored, so an app
  // can choose by its settings. A file whose row names a storage that is not
  // here is not found.
  storages: () => Storages
  // The storage new files go to, one of `storages`.
  newFileStorage: AppFileStorage
  // Who may do what with each tool (permissions/permissions.ts).
  access: AppAccess
  // Whether a tool on the project only reads for now, for everyone, such as
  // the ERM's later workbooks while its work is halted. Every write check
  // asks it.
  readOnlyNow?: (
    database: Pick<Database, "select">,
    projectId: string,
    toolId: string
  ) => Promise<boolean>
  // The workbooks in which a tool may be started on the project now, such as
  // those of Academy's open phases. Asked whenever the workflow works out which
  // tools may start, on top of its maps. With `hold`, it runs in the transaction
  // that starts a record, and holds what it read until that ends, so nothing
  // closes a workbook meanwhile. An app without it, such as the ERM, starts
  // tools by its maps alone.
  startableWorkbooks?: (
    database: Pick<Database, "select">,
    projectId: string,
    options: { hold: boolean }
  ) => Promise<readonly AppWorkbook[]>
  // Why a person may not comment on a tool of the project, though they may
  // read it, in the words they see. Undefined when they may. Reading the
  // comments never asks it.
  commentRefusal?: (
    database: Pick<Database, "select">,
    actor: string,
    record: { projectId: string; toolId: string }
  ) => Promise<string | undefined>
  // Whether a comment can be about one row of a table and mention people with @
  // (comments/comment-rows.ts, comments/mentionable.ts). Such an app has the kind
  // of notification `mentioned`. Left out, comments are about a whole tool and @ is
  // ordinary text, as in the ERM.
  rowComments?: boolean
  // Whether a pick list of another tool's rows reads that tool's record in any
  // state but void, such as Academy's, where the screens of a phase are drafts
  // together. Left out, it reads only locked records, as in the ERM.
  picksFromDrafts?: boolean
  // The order each workbook's tools open in, one map per workbook
  // (workflow/map.ts). A workbook with no map opens none of its tools.
  workflowMaps: readonly WorkbookMap[]
  // Whether every tool on the project can be started at once, without
  // waiting for the tools before it, such as the ERM's test projects in
  // development. Each workbook still opens in order.
  opensEveryTool?: (projectName: string) => boolean
}

type RolesByTool = ReadonlyMap<string, readonly AppRole[]>

export type AppAccess = {
  // The permissions matrix: for each tool, each role's RW, RO or RA.
  matrix: AccessMatrix
  // Roles that approve a tool though the matrix has them only read or write
  // it, such as the ERM's PM on D1.2.
  extraApprovers: RolesByTool
  // Roles that write a tool though the matrix has them only read or approve
  // it.
  extraWriters: RolesByTool
  // Roles that may ask for a change to a locked record though they only
  // read it.
  extraChangeRequesters: RolesByTool
  // Company-wide roles that count on every project, such as the ERM's
  // IT/Admin. Any other company-wide role is only a qualification.
  everyProjectRoles: readonly AppRole[]
  // Roles that decide a change to a locked record, told when one waits,
  // such as the ERM's PM.
  changeDeciders: readonly AppRole[]
  // The company-wide role that runs the app: it creates projects and sees
  // every one, such as the ERM's IT/Admin.
  admin: AppRole
  // The project role that sets a project's status, such as on hold, the
  // ERM's PM.
  statusSetter: AppRole
}

// The app defines itself once as it starts, such as in its instrumentation.ts,
// test setup and scripts. The definition is kept on the process's global
// object, so every bundle of the server reads the same one.
// SAFETY: only defineApp and getApp touch `imhogenApp`, and defineApp only
// writes an AppDefinition.
const shared = globalThis as typeof globalThis & {
  imhogenApp?: AppDefinition
}

export function defineApp(app: AppDefinition): void {
  shared.imhogenApp = app
}

export function getApp(): AppDefinition {
  const app = shared.imhogenApp

  if (!app) {
    throw new EngineError(
      "INVALID_STATE",
      "No app is defined: the app loads its definition as it starts"
    )
  }

  return app
}

// A tool's ID in what people read: a notification, an email or a refusal.
export function shownToolId(toolId: string): string {
  return getApp().shownToolId?.(toolId) ?? toolId
}

export function isAppRole(value: unknown): value is AppRole {
  return getApp().roles.some((role) => role === value)
}

// Whether a role is the app's client role. Never, in an app without one.
export function isClientRole(role: AppRole): boolean {
  return role === getApp().clientRole
}

// The app's client role as a list, to find who holds it: empty in an app
// without one.
export function clientRoles(): AppRole[] {
  const { clientRole } = getApp()

  return clientRole === undefined ? [] : [clientRole]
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
