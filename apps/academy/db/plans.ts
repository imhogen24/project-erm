import { z } from "zod"

// Academy's plans, as data. A workspace stores only its plan's key and any
// limits of its own (db/schema/workspaces.ts), so a change here reaches every
// workspace on the plan. How to add a limit is in docs/ACADEMY_STUDIOS/_.md.
export const planKeys = ["academy_free", "capstone_pro", "studio_ai"] as const

export type PlanKey = (typeof planKeys)[number]

// How many a workspace may have. Null is no limit.
const amount = z.int().min(0).nullable()

const included = z.boolean()

// Every limit, once. The defaults are Academy Free.
const limitsSchema = z.strictObject({
  activeProjects: amount.default(1),
  studentsInTeam: amount.default(4),
  // The linked machine projects of one open process project that take no place
  // among the active projects (server/projects/count-projects.ts).
  machinesBesideProcess: amount.default(1),
  severalSupervisors: included.default(false),
  dataImport: included.default(false),
  pdfWithoutWatermark: included.default(false),
  completenessCheck: included.default(false),
  meetingCalendar: included.default(false),
  emailBuilder: included.default(false),
  aiHelpers: included.default(false),
  aiMinutesSuggestions: included.default(false),
  ownStandardsLibrary: included.default(false),
  teamOverview: included.default(false),
  clientPortal: included.default(false),
  // Something owed, not something a plan includes: true means the team pays.
  paysClosingFee: z.boolean().default(true),
})

export type Limits = z.output<typeof limitsSchema>

export type Limit = keyof Limits

export type Plan = {
  key: PlanKey
  name: string
  // Where there is room for one word, as on the sidebar's workspace card.
  shortName: string
  limits: Limits
}

const capstonePro = limitsSchema.parse({
  activeProjects: 3,
  studentsInTeam: null,
  severalSupervisors: true,
  dataImport: true,
  pdfWithoutWatermark: true,
  completenessCheck: true,
  meetingCalendar: true,
  emailBuilder: true,
  paysClosingFee: false,
})

export const plans = {
  academy_free: {
    key: "academy_free",
    name: "Academy Free",
    shortName: "Free",
    limits: limitsSchema.parse({}),
  },
  capstone_pro: {
    key: "capstone_pro",
    name: "Capstone Pro",
    shortName: "Pro",
    limits: capstonePro,
  },
  studio_ai: {
    key: "studio_ai",
    name: "Studio AI",
    shortName: "AI",
    limits: limitsSchema.parse({
      ...capstonePro,
      activeProjects: null,
      aiHelpers: true,
      aiMinutesSuggestions: true,
      ownStandardsLibrary: true,
      teamOverview: true,
      clientPortal: true,
    }),
  },
} satisfies Record<PlanKey, Plan>

type LimitFields = (typeof limitsSchema)["shape"]

type OwnLimitFields = {
  [Key in Limit]: z.ZodOptional<ReturnType<LimitFields[Key]["unwrap"]>>
}

// SAFETY: every key of limitsSchema is kept, and each value is that
// limit without its default, made optional. Object.fromEntries loses the keys.
const ownLimitFields = Object.fromEntries(
  Object.entries(limitsSchema.shape).map(([limit, value]) => [
    limit,
    value.unwrap().optional(),
  ])
) as OwnLimitFields

// The limits one workspace has another value for. The defaults are taken off,
// so a limit left out stays left out and follows the plan.
export const ownLimitsSchema = z.strictObject(ownLimitFields)

export type OwnLimits = z.output<typeof ownLimitsSchema>
