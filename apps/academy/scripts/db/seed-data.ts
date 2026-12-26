import type { PlanKey } from "@/db/plans"
import type { JsonObject, ProjectDetails, ServiceTrack } from "@/db/schema"
import type { TeamKind } from "@/db/supervisor-lists"
import type { PersonDetails } from "@/lib/account-details"
import type { SigningRole } from "@/lib/phase-signers"
import type { LimitKey } from "@/lib/project-limits"
import type { TeamRole } from "@/lib/role-names"
import { universities, universityName } from "@/lib/universities"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  LIFE_PHASE_ANALYSIS,
  PLAN_AND_STRATEGY,
} from "@/lib/tool-id"

import {
  sampleBrief,
  sampleCycles,
  sampleLifePhases,
  samplePlan,
  sampleTexts,
} from "./seed-brief"

type SeedPerson = {
  name: string
  email: string
  // Holds the IMHOGEN role, so they are never asked to set up an account.
  isStaff?: boolean
  // Left out for someone who has not set up their account yet.
  details?: PersonDetails
}

type SeedWorkspace = {
  name: string
  plan: PlanKey
  owner: SeedPerson
  members: SeedPerson[]
}

const atKnust = (
  persona: PersonDetails["persona"],
  phone: string
): PersonDetails => ({
  persona,
  phone,
  university: universityName(universities[0]!),
  department: "Mechanical",
})

// The team and the lecturer in the sample charter (workbook 01, AC0-02 and
// AC0-03). Their addresses end in .example, a reserved ending that never
// receives mail.
const kwaku: SeedPerson = {
  name: "Kwaku Boateng",
  email: "student.lead@university.example",
  details: atKnust("student", "+233 24 123 4567"),
}

const esi: SeedPerson = {
  name: "Esi Mansah",
  email: "design.lead@university.example",
  details: atKnust("student", "+233 20 123 4567"),
}

// Confirmed but not set up, to see Set up your account.
const yaw: SeedPerson = {
  name: "Yaw Frimpong",
  email: "analysis.eng@university.example",
}

const mensahBonsu: SeedPerson = {
  name: "Dr. K. Mensah-Bonsu",
  email: "supervisor.cl3@university.example",
  details: atKnust("lecturer", "+233 50 123 4567"),
}

const ama: SeedPerson = {
  name: "Ama Owusu",
  email: "ops@imhogen.example",
  isStaff: true,
}

const akua: SeedPerson = {
  name: "Prof. Akua Sarpong",
  email: "department.contact@university.example",
  details: atKnust("lecturer", "+233 54 123 4567"),
}

const kofi: SeedPerson = {
  name: "Kofi Asante",
  email: "association.contact@university.example",
  details: atKnust("student", "+233 55 123 4567"),
}

const abena: SeedPerson = {
  name: "Abena Darkoa",
  email: "cad.specialist@university.example",
  details: atKnust("student", "+233 27 123 4567"),
}

// A lecturer who left Set up your account on Student, to see Change to lecturer.
const selorm: SeedPerson = {
  name: "Dr. Selorm Agbeko",
  email: "selorm.agbeko@university.example",
  details: atKnust("student", "+233 26 123 4567"),
}

// A student who runs a project alone, and the lecturer who supervises it. She is
// not on the list of Mechanical.
const kojo: SeedPerson = {
  name: "Kojo Antwi",
  email: "test.engineer@university.example",
  details: atKnust("student", "+233 57 123 4567"),
}

const akosua: SeedPerson = {
  name: "Dr. Akosua Tetteh",
  email: "visiting.lecturer@university.example",
  details: atKnust("lecturer", "+233 56 123 4567"),
}

const nanaYaa: SeedPerson = {
  name: "Nana Yaa Serwaa",
  email: "test.lead@university.example",
  details: atKnust("student", "+233 59 123 4567"),
}

const kwesi: SeedPerson = {
  name: "Kwesi Appiah",
  email: "research.lead@university.example",
  details: atKnust("student", "+233 53 123 4567"),
}

export const seededPeople: SeedPerson[] = [
  kwaku,
  esi,
  yaw,
  mensahBonsu,
  ama,
  akua,
  kofi,
  abena,
  selorm,
  kojo,
  akosua,
  nanaYaa,
  kwesi,
]

// Everyone's, on a local database only.
export const SEED_PASSWORD = "password"

export const seededWorkspaces: SeedWorkspace[] = [
  {
    name: "KNUST MechEng Capstone 2026",
    plan: "academy_free",
    owner: kwaku,
    members: [esi, abena],
  },
  {
    name: "Cassava Processing Group 2026",
    plan: "capstone_pro",
    owner: esi,
    members: [abena],
  },
  {
    name: "Mensah-Bonsu Capstone Teams 2026",
    plan: "academy_free",
    owner: mensahBonsu,
    members: [],
  },
  {
    name: "Flour Line Team 2026",
    plan: "capstone_pro",
    owner: abena,
    members: [kofi],
  },
  {
    name: "Flash Dryer Research 2026",
    plan: "academy_free",
    owner: kofi,
    members: [],
  },
  {
    name: "Grater Team 2026",
    plan: "academy_free",
    owner: nanaYaa,
    members: [],
  },
  {
    name: "Slicer Team 2026",
    plan: "academy_free",
    owner: kojo,
    members: [],
  },
  {
    name: "Solar Drying Team 2026",
    plan: "capstone_pro",
    owner: kwesi,
    members: [],
  },
]

// The one department and the one association, which IMHOGEN's staff made. Each
// has one contact, and one supervisor on its list.
export const seededBy = ama

export const seededGroups = {
  knustMechanical: {
    group: {
      kind: "department",
      university: universityName(universities[0]!),
      department: "Mechanical",
      emailDomains: ["university.example"],
    },
    contact: {
      person: akua,
      position: "department_contact",
      howChecked: "Called the department office",
    },
    listed: {
      name: mensahBonsu.name,
      email: mensahBonsu.email,
      phone: "+233501234567",
      title: "Senior Lecturer (Course PM)",
      addedBy: akua,
    },
  },
  mechEngAssociation: {
    group: { kind: "association", name: "MechEng Student Assoc." },
    contact: {
      person: kofi,
      position: "association_admin",
      howChecked: "Called the association's patron",
    },
    listed: {
      name: "Ing. Yaa Boakye",
      email: "yaa.boakye@millworks.example",
      phone: undefined,
      title: "Production engineer, Boakye Millworks",
      addedBy: ama,
    },
  },
} as const

type SeedProject = {
  requestId: string
  name: string
  serviceTrack: ServiceTrack
  // One of seededWorkspaces.
  workspace: string
  // The first one leads the project, and asks for the supervisor. The others
  // accepted an invitation.
  team: [
    { person: SeedPerson; role: "PL" },
    ...{ person: SeedPerson; role: TeamRole }[],
  ]
  // The other roles of the one who leads it.
  leaderAlso?: TeamRole[]
  // What the project form holds. Its output fits the route.
  details: Pick<
    ProjectDetails,
    | "problemStatement"
    | "academicLevel"
    | "defenceDate"
    | "durationWeeks"
    | "output"
  >
  teamKind: TeamKind
  group?: keyof typeof seededGroups
  supervisor: { name: string; email: string; phone?: string; title: string }
  // Who confirmed the supervisor on the day they were asked for. Left out for one
  // the list confirms, and for one who waits.
  confirmedBy?: SeedPerson
  // Set for a supervisor who accepted. The others have a pending invitation.
  supervisorAccepted?: SeedPerson
  invited?: {
    student?: { person: SeedPerson; role: TeamRole }
    mentor?: SeedPerson
  }
  // The start date of a calendar proposed on the dates the app works out.
  proposedFrom?: string
  // Whether the supervisor agreed it, so the project is ready.
  isAgreed?: boolean
  // How many working days ago the calendar was proposed and agreed. Today when
  // left out.
  calendarDaysAgo?: number
  // How many working days ago they asked.
  askedDaysAgo: number
}

// Research that Kwesi runs alone, whose feasibility phase ends badly (seededResearch).
const dryingResearch = (
  requestId: string,
  name: string,
  problemStatement: string
): SeedProject => ({
  requestId,
  name,
  serviceTrack: "AC-RD",
  workspace: "Solar Drying Team 2026",
  team: [{ person: kwesi, role: "PL" }],
  leaderAlso: ["DE", "AN"],
  details: {
    problemStatement,
    academicLevel: "final_year_capstone",
    defenceDate: "2027-05-28",
    durationWeeks: 20,
    output: "research",
  },
  teamKind: "university_course",
  group: "knustMechanical",
  supervisor: {
    name: mensahBonsu.name,
    email: mensahBonsu.email,
    phone: "+233 50 123 4567",
    title: "Senior Lecturer (Course PM)",
  },
  supervisorAccepted: mensahBonsu,
  proposedFrom: "2027-01-04",
  isAgreed: true,
  calendarDaysAgo: 9,
  askedDaysAgo: 10,
})

export const seededProjects: SeedProject[] = [
  {
    requestId: "IGA-2026-001",
    name: "Automated Cassava Peeler & Grater Prototype",
    serviceTrack: "AC-PD",
    workspace: "KNUST MechEng Capstone 2026",
    team: [
      { person: kwaku, role: "PL" },
      { person: esi, role: "DE" },
      { person: abena, role: "CA" },
    ],
    details: {
      problemStatement:
        "Design and test a safe, high-throughput cassava peeling and grating machine for small-scale processors.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-15",
      durationWeeks: 16,
      output: "machine",
    },
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: mensahBonsu.name,
      email: mensahBonsu.email,
      phone: "+233 50 123 4567",
      title: "Senior Lecturer (Course PM)",
    },
    supervisorAccepted: mensahBonsu,
    invited: { student: { person: yaw, role: "AN" } },
    proposedFrom: "2027-01-04",
    askedDaysAgo: 0,
  },
  {
    requestId: "IGA-2026-002",
    name: "Cassava Flour Line, 1,000 kg/hr",
    serviceTrack: "AC-PR-B",
    workspace: "Flour Line Team 2026",
    team: [{ person: abena, role: "PL" }],
    details: {
      problemStatement:
        "Processors around Techiman lose fresh cassava because no nearby plant can take it within two days. Design a line that turns 1,000 kg of roots an hour into dry, food-grade flour.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-06-30",
      durationWeeks: 24,
      output: "new_line",
    },
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: "Dr. Efua Quaye",
      email: "efua.quaye@university.example",
      title: "Senior Lecturer, Process Engineering",
    },
    askedDaysAgo: 3,
  },
  {
    requestId: "IGA-2026-003",
    name: "Solar-Biomass Flash Dryer",
    serviceTrack: "AC-RD",
    workspace: "Flash Dryer Research 2026",
    team: [{ person: kofi, role: "PL" }],
    details: {
      problemStatement:
        "Sun-dried cassava mash takes three days and often moulds in the rainy season. Find out whether a flash dryer heated by the sun and by crop waste can dry it safely within minutes.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-05-28",
      durationWeeks: 20,
      output: "research",
    },
    teamKind: "student_association",
    group: "mechEngAssociation",
    supervisor: {
      name: "Ing. Kwabena Ofori",
      email: "k.ofori@drytech.example",
      title: "Drying engineer, DryTech",
    },
    invited: { mentor: akua },
    askedDaysAgo: 1,
  },
  {
    requestId: "IGA-2026-004",
    name: "Bench-Top Meat Slicer",
    serviceTrack: "AC-PD",
    workspace: "Cassava Processing Group 2026",
    team: [{ person: esi, role: "PL" }],
    details: {
      problemStatement:
        "Small butcheries slice meat by hand, which is slow, uneven and often cuts fingers. Design a bench-top slicer that a single person can use, clean and afford.",
      academicLevel: "student_competition",
      defenceDate: "2027-04-30",
      durationWeeks: 16,
      output: "machine",
    },
    teamKind: "independent",
    supervisor: {
      name: "Ing. Adwoa Badu",
      email: "a.badu@slicers.example",
      title: "Product engineer, Badu Slicers",
    },
    askedDaysAgo: 1,
  },
  {
    requestId: "IGA-2026-005",
    name: "Workshop Layout Improvement",
    serviceTrack: "AC-PR-A",
    workspace: "Flour Line Team 2026",
    team: [{ person: abena, role: "PL" }],
    details: {
      problemStatement:
        "Jobs in the department workshop wait longer between machines than on them. Map how work moves today and find a layout that cuts the walking and the waiting.",
      academicLevel: "course_mini_project",
      defenceDate: "2027-03-26",
      durationWeeks: 12,
      output: "existing_process",
    },
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: "Dr. Nana Adjei",
      email: "n.adjei@mail.example",
      title: "Lecturer, Industrial Engineering",
    },
    askedDaysAgo: 6,
  },
  {
    requestId: "IGA-2026-006",
    name: "Cassava Peeler for Small Processors",
    serviceTrack: "AC-PD",
    workspace: "Cassava Processing Group 2026",
    team: [
      { person: esi, role: "PL" },
      { person: abena, role: "AN" },
    ],
    leaderAlso: ["DE"],
    details: {
      problemStatement:
        "Small-scale processors peel and grate cassava by hand, which wastes 18–25% of each tuber, tires and cuts their hands, and gives mash of uneven particle size. Design a safe, hygienic machine that does both.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
    },
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: mensahBonsu.name,
      email: mensahBonsu.email,
      phone: "+233 50 123 4567",
      title: "Senior Lecturer (Course PM)",
    },
    supervisorAccepted: mensahBonsu,
    proposedFrom: "2027-01-04",
    isAgreed: true,
    askedDaysAgo: 0,
  },
  {
    requestId: "IGA-2026-007",
    name: "Cassava Grater with Interlocked Hopper",
    serviceTrack: "AC-PD",
    workspace: "Flour Line Team 2026",
    team: [
      { person: abena, role: "PL" },
      { person: kofi, role: "AN" },
    ],
    leaderAlso: ["DE"],
    details: {
      problemStatement:
        "Market graters in Techiman run with an open hopper, and operators lose fingertips clearing jams by hand. Design a grater whose drum stops the moment its hopper is opened.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
    },
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: mensahBonsu.name,
      email: mensahBonsu.email,
      phone: "+233 50 123 4567",
      title: "Senior Lecturer (Course PM)",
    },
    supervisorAccepted: mensahBonsu,
    proposedFrom: "2027-01-04",
    isAgreed: true,
    calendarDaysAgo: 3,
    askedDaysAgo: 4,
  },
  {
    requestId: "IGA-2026-008",
    name: "Cassava Grater with Dust Cover",
    serviceTrack: "AC-PD",
    workspace: "Grater Team 2026",
    team: [{ person: nanaYaa, role: "PL" }],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "Dry peel dust and splashes from open graters settle on the mash and in the operator's lungs. Design a grater whose cover keeps both inside and lifts off for cleaning.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
    },
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: mensahBonsu.name,
      email: mensahBonsu.email,
      phone: "+233 50 123 4567",
      title: "Senior Lecturer (Course PM)",
    },
    supervisorAccepted: mensahBonsu,
    proposedFrom: "2027-01-04",
    isAgreed: true,
    calendarDaysAgo: 12,
    askedDaysAgo: 12,
  },
  {
    requestId: "IGA-2026-009",
    name: "Cassava Slicer for Cooperatives",
    serviceTrack: "AC-PD",
    workspace: "Slicer Team 2026",
    team: [{ person: kojo, role: "PL" }],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "Cooperatives around Ejura slice cassava for drying with kitchen knives, so the chips are uneven, dry badly and often mould. Design a slicer two members can run that cuts even chips safely.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
    },
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: akosua.name,
      email: akosua.email,
      phone: "+233 56 123 4567",
      title: "Visiting Lecturer, Machine Design",
    },
    confirmedBy: ama,
    supervisorAccepted: akosua,
    proposedFrom: "2027-01-04",
    isAgreed: true,
    calendarDaysAgo: 18,
    askedDaysAgo: 20,
  },
  dryingResearch(
    "IGA-2026-011",
    "Solar Cabinet Dryer for Cassava Chips",
    "Cassava chips dried on roadside mats take four days and pick up dust and mould. Find out whether a solar cabinet can bring them to 12% moisture within two days in the rainy season."
  ),
  dryingResearch(
    "IGA-2026-012",
    "Biogas Dryer for Cassava Peels",
    "Processors throw away the peels, which rot beside the shed. Find out whether the biogas from one processor's own peels can dry the rest of them into animal feed."
  ),
]

// The first 18 parts of the tab P6.1 Master BOM of workbook 02E: the name, how
// many, made or bought, and the mass (kg) and cost (GHS) of one.
const masterBom: [string, number, "Make" | "Buy", number, number][] = [
  ["Base Frame Weldment (40x40x3 SHS)", 1, "Make", 13.8, 390],
  ["Hygienic Top Deck & Peeler Hopper", 1, "Make", 5.8, 360],
  ["Abrasive Peeling Drum (Ø280x400 mm)", 1, "Make", 4.6, 310],
  ["Peeler Drive Shaft (Ø25 g6, R1.5 Keyway)", 1, "Make", 2, 195],
  ["Pillow Block Bearing Unit (UCP205)", 4, "Buy", 0.85, 85],
  ["Perforated Grating Drum (Ø220 mm)", 1, "Make", 2.4, 280],
  ["Grater Shaft & Hub Flange (H7/k6)", 1, "Make", 1.7, 185],
  ["Pusher Chute & Spring Guide", 1, "Make", 2.6, 190],
  ["Electric Motor (1.0 kW, 1400 rpm, 1-ph)", 1, "Buy", 9.8, 760],
  ["Slotted Motor Mount Plate (5 mm + Ribs)", 1, "Make", 1.9, 95],
  ["V-Belt & Pulley Transmission Set", 1, "Buy", 1.6, 145],
  ["2.0 mm SS304 Belt & Drum Guard (OPT-03)", 1, "Make", 1.85, 165],
  ["Interlock Hopper Lid & Latch", 1, "Make", 1.2, 115],
  ["IP54 E-Stop & DOL Starter Enclosure", 1, "Buy", 1.1, 155],
  ["3G2.5 Power Cord & Gland Kit", 1, "Buy", 0.6, 70],
  ["Removable Pulp & Starch Catch Tray", 1, "Make", 1.75, 160],
  ["Anti-Vibration Leveling Feet (M10)", 4, "Buy", 0.15, 20],
  ["A2-70 Stainless Fastener Kit (M8/M10)", 1, "Buy", 0.9, 130],
]

type SeedScreens = {
  requestId: string
  records: {
    by: SeedPerson
    toolId: string
    values: JsonObject
    // A drawing on one of its canvases: the name of its two files in
    // public/seed-files, the scene to open again and its picture.
    drawing?: { field: string; picture: string }
  }[]
  comment?: {
    toolId: string
    by: SeedPerson
    body: string
    reply: { by: SeedPerson; body: string }
  }
}

const parts = masterBom.map(
  ([name, quantity, makeBuy, unitMass, unitCost]) => ({
    name,
    quantity,
    makeBuy,
    unitMass,
    unitCost,
  })
)

// What a team fills in on the screens of the first phase, and who does it.
const firstPhase = (
  lead: SeedPerson,
  other: SeedPerson
): SeedScreens["records"] => [
  {
    by: lead,
    toolId: DESIGN_BRIEF,
    values: sampleBrief,
    drawing: { field: "contextDiagram", picture: "system-boundary" },
  },
  { by: lead, toolId: LIFE_PHASE_ANALYSIS, values: sampleLifePhases },
  { by: lead, toolId: PLAN_AND_STRATEGY, values: samplePlan },
  { by: lead, toolId: CYCLE_PLAN, values: sampleCycles },
  {
    by: other,
    toolId: "S2",
    values: { parts, evidence: [{ description: "Field visit photo" }] },
  },
]

// What four teams have filled in on the screens of their first phase, and what
// was said about one of them.
export const seededScreens: SeedScreens[] = [
  {
    requestId: "IGA-2026-006",
    records: firstPhase(esi, abena),
    comment: {
      toolId: "S2",
      by: mensahBonsu,
      body: "The motor is the largest cost. Have you compared a second supplier?",
      reply: {
        by: abena,
        body: "Not yet. I will ask two shops this week.",
      },
    },
  },
  {
    requestId: "IGA-2026-007",
    records: firstPhase(abena, kofi),
  },
  {
    requestId: "IGA-2026-008",
    records: firstPhase(nanaYaa, nanaYaa),
  },
  {
    requestId: "IGA-2026-009",
    records: firstPhase(kojo, kojo),
  },
]

type SeedReview = {
  requestId: string
  limits: { by: SeedPerson; limit: LimitKey; value: string; reason: string }[]
  // Who answered Yes to every row of the release list.
  releasedBy: SeedPerson
  // Left out for a phase nobody signed and submitted yet.
  submitted?: {
    signatures: { by: SeedPerson; role: SigningRole }[]
    by: SeedPerson
    daysAgo: number
  }
}

const limitsSetBy = (by: SeedPerson): SeedReview["limits"] => [
  {
    by,
    limit: "budget_cap",
    value: "4200",
    reason: "The department pays for parts up to this amount.",
  },
  {
    by,
    limit: "max_dry_mass",
    value: "65",
    reason: "Two people must be able to lift it.",
  },
]

// How far the first phase of four projects is: one ready to be signed, two that
// wait for their supervisor, one of them for too long, and one that goes on in
// seededChange.
export const seededReviews: SeedReview[] = [
  {
    requestId: "IGA-2026-006",
    limits: limitsSetBy(mensahBonsu),
    releasedBy: esi,
  },
  {
    requestId: "IGA-2026-007",
    limits: limitsSetBy(mensahBonsu),
    releasedBy: abena,
    submitted: {
      signatures: [
        { by: abena, role: "PL" },
        { by: abena, role: "DE" },
        { by: kofi, role: "AN" },
      ],
      by: abena,
      daysAgo: 2,
    },
  },
  {
    requestId: "IGA-2026-008",
    limits: limitsSetBy(mensahBonsu),
    releasedBy: nanaYaa,
    submitted: {
      signatures: [
        { by: nanaYaa, role: "PL" },
        { by: nanaYaa, role: "DE" },
        { by: nanaYaa, role: "AN" },
      ],
      by: nanaYaa,
      daysAgo: 11,
    },
  },
  {
    requestId: "IGA-2026-009",
    limits: limitsSetBy(akosua),
    releasedBy: kojo,
    submitted: {
      signatures: [
        { by: kojo, role: "PL" },
        { by: kojo, role: "DE" },
        { by: kojo, role: "AN" },
      ],
      by: kojo,
      daysAgo: 6,
    },
  },
]

type SeedChange = {
  requestId: string
  // Asks, edits, signs and submits.
  student: SeedPerson
  roles: SigningRole[]
  // Approves.
  supervisor: SeedPerson
  // The second phase, approved before the change. It used what the change altered.
  next: { toolId: string; values: JsonObject }
  // The approved change to the first phase, and the answers it changed on one
  // screen. The rest of that screen stays.
  changed: {
    reason: string
    screens: string[]
    affectedIds: string
    edit: { toolId: string; values: JsonObject }
  }
  // The request that waits, on the first phase again.
  waiting: { reason: string; screens: string[]; daysAgo: number }
}

// A project whose first phase was changed after it was approved, and may change
// again.
export const seededChange: SeedChange = {
  requestId: "IGA-2026-008",
  student: nanaYaa,
  roles: ["PL", "DE", "AN"],
  supervisor: mensahBonsu,
  next: {
    toolId: "S3",
    values: {
      concept:
        "A perforated stainless drum under a hinged cover with a rubber seal. Dust stays in the hood, and the cover lifts off with two latches for washing.",
    },
  },
  changed: {
    reason: "The mill in Techiman needs 180 kg/hr, not 150 kg/hr.",
    screens: [DESIGN_BRIEF],
    affectedIds: "DS-014",
    edit: {
      toolId: DESIGN_BRIEF,
      values: {
        primaryObjective: sampleTexts.primaryObjective.replace(
          ">=150 kg/hr",
          ">=180 kg/hr"
        ),
      },
    },
  },
  waiting: {
    reason: "The bearing supplier only sells sets of three.",
    screens: ["S2"],
    daysAgo: 1,
  },
}

type SeedResearch = {
  requestId: string
  // Fills in, signs for these roles and submits.
  student: SeedPerson
  supervisor: SeedPerson
  // The phase with the result. The ones before it have no screens yet, and the last
  // of them was approved this many working days ago.
  phase: "04E"
  approvedDaysAgo: number
  screen: { toolId: string; values: JsonObject }
  submitted: { roles: SigningRole[]; daysAgo: number }
  // Left out while the supervisor has not decided.
  thesisOnly?: { reason: string; daysAgo: number }
}

export const seededResearch: SeedResearch[] = [
  {
    requestId: "IGA-2026-011",
    student: kwesi,
    supervisor: mensahBonsu,
    phase: "04E",
    approvedDaysAgo: 5,
    screen: {
      toolId: "S4",
      values: {
        verdict: "Insufficient Evidence to Conclude",
        basis: "Two rainy weeks left only three usable drying runs.",
      },
    },
    submitted: { roles: ["PL", "DE", "AN"], daysAgo: 1 },
  },
  {
    requestId: "IGA-2026-012",
    student: kwesi,
    supervisor: mensahBonsu,
    phase: "04E",
    approvedDaysAgo: 5,
    screen: {
      toolId: "S4",
      values: {
        verdict: "Not Currently Feasible",
        basis:
          "The peels of one processor give a tenth of the gas the dryer needs.",
      },
    },
    submitted: { roles: ["PL", "DE", "AN"], daysAgo: 3 },
    thesisOnly: {
      reason: "The numbers are clear. Write it up.",
      daysAgo: 2,
    },
  },
]
