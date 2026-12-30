import { defineApp, type AppDefinition } from "@imhogen/engine/app-definition"
import { seedFiles, type Storages } from "@imhogen/engine/files/storage"
import type { Access } from "@imhogen/engine/permissions"

import {
  roles,
  serviceTracks,
  studentRoles,
  type Role,
  type ServiceTrack,
} from "@/db/schema"
import { workbooks, type Workbook } from "@/db/workbook-list"
import { roleNames } from "@/lib/role-names"
import { shownToolId } from "@/lib/tool-id"
import { fileStorage } from "@/server/files/file-storage"
import { workbookTools } from "@/server/workbook-tools"

// Academy as the engine reads it: its roles and their names, routes, workbooks
// and phases, who may do what, and the running number of its projects. It loads
// with the tools and record hooks (lib/tools.ts) and in the test setup. It holds
// only data: a hook imports its code when it is first called.

// Academy has no shorter name for a route, so a tool for some routes only
// names the routes themselves.
const tierOf = {
  "AC-PD": "AC-PD",
  "AC-PR-A": "AC-PR-A",
  "AC-PR-B": "AC-PR-B",
  "AC-RD": "AC-RD",
} as const satisfies Record<ServiceTrack, ServiceTrack>

export type Tier = (typeof tierOf)[ServiceTrack]

declare module "@imhogen/engine/register" {
  interface Register {
    workbook: Workbook
    tier: Tier
  }
}

// IGA-2026-001: the engine writes the year's last two digits, so the first two
// are in the prefix.
export const sequences = {
  project: { prefix: "IGA-20", digits: 3 },
} as const

// What each role may do on a screen: any student fills it in, whatever their
// role, the supervisor approves, co-supervisors, observers and mentors read.
// Reading is all a co-supervisor and a mentor need to comment. IMHOGEN's staff may do nothing.
const onEveryTool = {
  ...Object.fromEntries(studentRoles.map((role) => [role, "RW" as const])),
  SUP: "RA",
  CoSupervisor: "RO",
  Observer: "RO",
  Mentor: "RO",
} satisfies Partial<Record<Role, Access>>

// Where Academy keeps its files, with the sample files of the seed data. Asked each time:
// Cloudflare R2, the disk that stands in for it, or none.
function storages(): Storages {
  const r2 = fileStorage()

  return r2 ? { r2, seed: seedFiles } : { seed: seedFiles }
}

// Academy has no outside client, so it names no `clientRole`, and its roles no
// department.
export const academyApp = {
  roles,
  roleTitles: new Map(roles.map((role) => [role, roleNames[role]])),
  checker: "SUP",
  tracks: serviceTracks,
  tierOf,
  workbooks,
  shownToolId,
  sequences,
  requestColumns: {
    "AC-PD": [],
    "AC-PR-A": [],
    "AC-PR-B": [],
    "AC-RD": [],
  },
  currency: "GHS",
  storages,
  newFileStorage: "r2",
  access: {
    matrix: Object.fromEntries(
      workbooks
        .flatMap((workbook) => workbookTools[workbook] ?? [])
        .map((toolId) => [toolId, onEveryTool])
    ),
    extraApprovers: new Map(),
    extraWriters: new Map(),
    extraChangeRequesters: new Map(),
    everyProjectRoles: [],
    changeDeciders: ["SUP"],
    admin: "IMHOGEN",
    statusSetter: "PL",
  },
  // A screen is filled in only while its phase is open.
  readOnlyNow: async (database, projectId, toolId) => {
    const { phaseOfTool } = await import("@/server/phases/read-phases")

    return (await phaseOfTool(database, projectId, toolId))?.state !== "open"
  },
  startableWorkbooks: async (database, projectId, options) => {
    const { openWorkbooks } = await import("@/server/phases/read-phases")

    return openWorkbooks(database, projectId, options)
  },
  commentRefusal: async (database, actor, record) => {
    const { commentRefusal } = await import("@/server/phases/comment-refusal")

    return commentRefusal(database, actor, record)
  },
  rowComments: true,
  // The screens of a phase are drafts together, and a changed phase becomes a
  // draft again.
  picksFromDrafts: true,
  // Every screen of a workbook may be started as soon as its phase is open.
  workflowMaps: workbooks.map((workbook) => ({ workbook, tools: [] })),
} satisfies AppDefinition

defineApp(academyApp)
