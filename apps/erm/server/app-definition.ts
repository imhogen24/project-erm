import { defineApp, type AppDefinition } from "@imhogen/engine/app-definition"
import { seedFiles, type Storages } from "@imhogen/engine/files/storage"
import { uploadThing } from "@imhogen/engine/files/uploadthing-storage"

import { roles, serviceTracks, type ServiceTrack } from "@/db/schema"
import { requestLayouts, submissionFields } from "@/lib/request-sheet"
import { roleInfo } from "@/lib/role-titles"
import { sequences } from "@/lib/sequences"
import { departments } from "@/server/document-control/departments"
import {
  extraApprovers,
  extraChangeRequesters,
  extraWriters,
  permissionMatrix,
} from "@/server/permissions/matrix"
import { opensEveryTool } from "@/server/workflow/dev-unlocked"
import { workflowMaps } from "@/server/workflow/maps"

// The ERM as the engine reads it: its roles and their names, tracks,
// workbooks, running numbers, permissions and workflow maps. It loads with the
// ERM's tools and record hooks (lib/tools.ts), in the test setup, and before
// the tools are defined (workbooks/index.ts), so it is in place before a tool
// is defined or a check runs. It holds only data: a hook imports its code when
// it is first called, so loading the definition never loads the code that
// uses it.

// The 14 workbooks. A registered tool belongs to one of them, and its workbook
// is read only from here, never from the letters of its id.
export const workbooks = [
  "wb01",
  "wb02",
  "wb03",
  "wb04",
  "wb05",
  "wb06",
  "wb07",
  "wb08",
  "wb09",
  "wb10",
  "wb11",
  "wb12",
  "wb13",
  "wb14",
] as const

export type Workbook = (typeof workbooks)[number]

// A tool for one tier only names it: 1 or 3.
const tierOf = { Tier_1: 1, Tier_3: 3 } as const satisfies Record<
  ServiceTrack,
  number
>

export type Tier = (typeof tierOf)[ServiceTrack]

declare module "@imhogen/engine/register" {
  interface Register {
    workbook: Workbook
    tier: Tier
  }
}

// The columns each track's website form holds, with when it came in.
function requestColumnsOf(track: ServiceTrack): string[] {
  return [
    ...requestLayouts[track].flatMap((group) => group.fields),
    ...submissionFields,
  ].map((field) => field.column)
}

// Where the ERM keeps its files, with the sample files of the seed data.
const storages: Storages = { uploadthing: uploadThing, seed: seedFiles }

export const ermApp = {
  roles,
  roleTitles: new Map(
    roles.map((role) => [role, roleInfo.get(role)?.title ?? role])
  ),
  clientRole: "Client",
  departments: new Map(roles.map((role) => [role, departments[role]])),
  checker: "PM",
  tracks: serviceTracks,
  tierOf,
  workbooks,
  sequences,
  requestColumns: {
    Tier_1: requestColumnsOf("Tier_1"),
    Tier_3: requestColumnsOf("Tier_3"),
  },
  currency: "GHS",
  storages: () => storages,
  newFileStorage: "uploadthing",
  access: {
    matrix: permissionMatrix,
    extraApprovers,
    extraWriters,
    extraChangeRequesters,
    everyProjectRoles: ["IT/Admin", "MKT"],
    changeDeciders: ["PM"],
    admin: "IT/Admin",
    statusSetter: "PM",
  },
  // A halted project's later workbooks only read (permissions/work-halted.ts).
  readOnlyNow: async (database, projectId, toolId) => {
    const { haltedFor } = await import("@/server/permissions/work-halted")

    return haltedFor(database, projectId, toolId)
  },
  workflowMaps,
  // The Dev test projects in development (workflow/dev-unlocked.ts).
  opensEveryTool,
} satisfies AppDefinition

defineApp(ermApp)
