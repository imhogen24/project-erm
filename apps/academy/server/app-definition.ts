import { defineApp, type AppDefinition } from "@imhogen/engine/app-definition"

import { roles, serviceTracks, type Role, type ServiceTrack } from "@/db/schema"

// Academy as the engine reads it: its roles and their names, routes and
// workbooks. No tool exists yet, so its permissions matrix, workflow maps,
// running numbers and request columns are empty. It loads with the record hooks
// (lib/tools.ts) and in the test setup.

// The 24 workbooks: the charter, then one per phase of product design (02),
// process design (03) and applied research (04).
export const workbooks = [
  "01",
  "02A",
  "02B",
  "02C",
  "02D",
  "02E",
  "02F",
  "02G",
  "03A",
  "03B",
  "03C",
  "03D",
  "03E",
  "03F",
  "03G",
  "03H",
  "04A",
  "04B",
  "04C",
  "04D",
  "04E",
  "04F",
  "04G",
  "04H",
] as const

export type Workbook = (typeof workbooks)[number]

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

const roleTitles = {
  PL: "Project Lead",
  DE: "Design Lead",
  AN: "Analysis & Simulation Engineer",
  CA: "CAD & Drafting Specialist",
  TE: "Prototype & Test Engineer",
  SUP: "Supervisor",
  Observer: "Observer",
  IMHOGEN: "IMHOGEN staff",
} satisfies Record<Role, string>

// Academy has no outside client, so it names no `clientRole`.
export const academyApp = {
  roles,
  roleTitles: new Map(roles.map((role) => [role, roleTitles[role]])),
  tracks: serviceTracks,
  tierOf,
  workbooks,
  sequences: {},
  requestColumns: {
    "AC-PD": [],
    "AC-PR-A": [],
    "AC-PR-B": [],
    "AC-RD": [],
  },
  currency: "GHS",
  access: {
    matrix: {},
    extraApprovers: new Map(),
    extraWriters: new Map(),
    extraChangeRequesters: new Map(),
    everyProjectRoles: [],
    changeDeciders: ["SUP"],
    admin: "IMHOGEN",
    statusSetter: "PL",
  },
  workflowMaps: [],
} satisfies AppDefinition

defineApp(academyApp)
