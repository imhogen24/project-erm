import type { PlanKey } from "@/db/plans"
import type { JsonObject, ProjectDetails, ServiceTrack } from "@/db/schema"
import type { TeamKind } from "@/db/supervisor-lists"
import type { PersonDetails } from "@/lib/account-details"
import type { SigningRole } from "@/lib/phase-signers"
import type { LimitKey } from "@/lib/project-limits"
import type { TeamRole } from "@/lib/role-names"
import { universities, universityName } from "@/lib/universities"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  CYCLE_PLAN,
  DESIGN_BRIEF,
  ENV_REG_REQS,
  FUNCTION_STRUCTURE,
  GEMBA_AND_ISSUES,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  MORPH_MATRIX,
  ORGANS,
  PLAN_AND_STRATEGY,
  PROCESS_SEQUENCE,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  STAKEHOLDER_CONTEXT,
  SCOPE_AND_SIPOC,
  STAKEHOLDER_REVIEW,
  SYSTEM_REQS,
  TRANSFORMATION,
} from "@/lib/tool-id"

import {
  sampleBrief,
  sampleCycles,
  sampleLifePhases,
  samplePlan,
  sampleTexts,
} from "@/samples/brief"
import {
  sampleChoice,
  sampleChoiceSettled,
  sampleSynthesis,
} from "@/samples/concept-choice"
import { feasibilityAnswers } from "./seed-feasibility"
import { sampleClarifications, sampleInquiry } from "./seed-inquiry"
import { sampleContext, sampleProblems } from "./seed-problem"
import {
  sampleGemba,
  sampleReview,
  sampleScope,
  sampleSequence,
} from "./seed-process"
import {
  sampleFunctions,
  sampleMatrix,
  sampleOrgans,
  sampleTransformation,
} from "@/samples/concepts"
import {
  sampleEnvRegReqs,
  sampleLifePhaseReqs,
  sampleSpec,
  sampleSystemReqs,
} from "@/samples/spec"

export type SeedPerson = {
  name: string
  email: string
  // Holds the IMHOGEN role, so they are never asked to set up an account.
  isStaff?: boolean
  // Holds the Finance role, and is not asked either.
  isFinance?: boolean
  // Left out for someone who has not set up their account yet.
  details?: PersonDetails
}

export type SeedWorkspace = {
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

// Leads the team that improves a cassava line, the sample of workbook 03A.
const kwame: SeedPerson = {
  name: "Kwame Boateng",
  email: "line.lead@university.example",
  details: atKnust("student", "+233 26 765 4321"),
}

// Times the stations of a cassava line, for the sample screen of charts.
const akuaMensimah: SeedPerson = {
  name: "Akua Mensimah",
  email: "line.analyst@university.example",
  details: atKnust("student", "+233 27 765 4321"),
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

// IMHOGEN's finance staff, who look after the vouchers.
export const finance: SeedPerson = {
  name: "Efua Sackey",
  email: "finance@imhogen.example",
  isFinance: true,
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

// A student whose project is in its second phase.
const efuaDarko: SeedPerson = {
  name: "Efua Darko",
  email: "concept.lead@university.example",
  details: atKnust("student", "+233 24 765 1234"),
}

const kwesi: SeedPerson = {
  name: "Kwesi Appiah",
  email: "research.lead@university.example",
  details: atKnust("student", "+233 24 987 6543"),
}

// The team of the student association: its lead, the engineer on the association's
// list who supervises it, and the outside expert who advises it.
const adwoa: SeedPerson = {
  name: "Adwoa Nyarko",
  email: "association.lead@university.example",
  details: atKnust("student", "+233 28 123 4567"),
}

const yaa: SeedPerson = {
  name: "Ing. Yaa Boakye",
  email: "yaa.boakye@millworks.example",
  details: atKnust("lecturer", "+233 53 123 4567"),
}

const ingKojo: SeedPerson = {
  name: "Ing. Kojo Antwi",
  email: "mentor@millworks.example",
  details: atKnust("lecturer", "+233 23 123 4567"),
}

// The two who design a whole flour line, whose custom machines become projects of
// their own.
const efua: SeedPerson = {
  name: "Efua Ansah",
  email: "process.lead@university.example",
  details: atKnust("student", "+233 24 765 4321"),
}

const mawuli: SeedPerson = {
  name: "Mawuli Tetteh",
  email: "process.analyst@university.example",
  details: atKnust("student", "+233 20 765 4321"),
}

// The student who runs the research on flash drying alone.
const amaOsei: SeedPerson = {
  name: "Ama Osei",
  email: "dryer.lead@university.example",
  details: atKnust("student", "+233 24 876 5432"),
}

export const seededPeople: SeedPerson[] = [
  kwaku,
  kwame,
  akuaMensimah,
  esi,
  yaw,
  mensahBonsu,
  ama,
  finance,
  akua,
  kofi,
  abena,
  selorm,
  kojo,
  akosua,
  nanaYaa,
  efuaDarko,
  kwesi,
  amaOsei,
  adwoa,
  yaa,
  ingKojo,
  efua,
  mawuli,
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
    name: "Cassava Line Team 2026",
    plan: "academy_free",
    owner: kwame,
    members: [],
  },
  {
    name: "Station Timing Team 2026",
    plan: "academy_free",
    owner: akuaMensimah,
    members: [],
  },
  {
    name: "Flash Dryer Research 2026",
    plan: "academy_free",
    owner: kofi,
    members: [],
  },
  {
    name: "Flour Line Machines 2026",
    plan: "academy_free",
    owner: efua,
    members: [mawuli],
  },
  {
    name: "Gari Line Team 2026",
    plan: "academy_free",
    owner: mawuli,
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
    name: "Cassava Concept Team 2026",
    plan: "academy_free",
    owner: efuaDarko,
    members: [],
  },
  {
    name: "Solar Drying Team 2026",
    plan: "capstone_pro",
    owner: kwesi,
    members: [],
  },
  {
    name: "Flash Drying Research Team 2026",
    plan: "academy_free",
    owner: amaOsei,
    members: [],
  },
  {
    name: "Association Workshop Team 2026",
    plan: "academy_free",
    owner: adwoa,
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
      name: yaa.name,
      email: yaa.email,
      phone: undefined,
      title: "Production engineer, Boakye Millworks",
      addedBy: ama,
    },
  },
} as const

export type SeedProject = {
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
  // An association mentor who accepted.
  mentorAccepted?: SeedPerson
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
  // Its ID is after that of the project started from a machine (seededOrigin), which
  // takes the next number of the app's counter.
  isAfterLinked?: true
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
  {
    requestId: "IGA-2026-010",
    name: "Cassava Peeler with Twin Drums",
    serviceTrack: "AC-PD",
    workspace: "Cassava Concept Team 2026",
    team: [{ person: efuaDarko, role: "PL" }],
    leaderAlso: ["DE", "AN", "CA"],
    details: {
      problemStatement:
        "Small processors peel cassava with knives and grate it in a second machine, so peel, soil and mash mix on the way. Design one machine with a drum for each step that keeps the peel out of the mash.",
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
    calendarDaysAgo: 8,
    askedDaysAgo: 9,
  },
  {
    requestId: "IGA-2026-011",
    name: "Cassava Peeler for the Association Workshop",
    serviceTrack: "AC-PD",
    workspace: "Association Workshop Team 2026",
    team: [{ person: adwoa, role: "PL" }],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "The association peels cassava by hand for its yearly food fair, which takes a day and wastes a fifth of each tuber. Design a peeler its members can run and repair in their own workshop.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
    },
    teamKind: "student_association",
    group: "mechEngAssociation",
    supervisor: {
      name: yaa.name,
      email: yaa.email,
      title: "Production engineer, Boakye Millworks",
    },
    supervisorAccepted: yaa,
    mentorAccepted: ingKojo,
    proposedFrom: "2027-01-04",
    isAgreed: true,
    askedDaysAgo: 0,
  },
  dryingResearch(
    "IGA-2026-012",
    "Solar Cabinet Dryer for Cassava Chips",
    "Cassava chips dried on roadside mats take four days and pick up dust and mould. Find out whether a solar cabinet can bring them to 12% moisture within two days in the rainy season."
  ),
  dryingResearch(
    "IGA-2026-013",
    "Biogas Dryer for Cassava Peels",
    "Processors throw away the peels, which rot beside the shed. Find out whether the biogas from one processor's own peels can dry the rest of them into animal feed."
  ),
  {
    requestId: "IGA-2026-014",
    name: "HQCF Cassava Flour Line",
    serviceTrack: "AC-PR-B",
    workspace: "Flour Line Machines 2026",
    team: [
      { person: efua, role: "PL" },
      { person: mawuli, role: "AN" },
    ],
    leaderAlso: ["DE"],
    details: {
      problemStatement:
        "Bakeries in Kumasi import wheat flour while cassava rots at the farm gate. Design a line that turns 1,000 kg of fresh roots an hour into high-quality cassava flour a bakery can blend.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-05-28",
      durationWeeks: 20,
      output: "new_line",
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
    calendarDaysAgo: 8,
    askedDaysAgo: 8,
  },
  {
    requestId: "IGA-2026-015",
    name: "Cassava Processing Line Optimization",
    serviceTrack: "AC-PR-A",
    workspace: "Cassava Line Team 2026",
    team: [{ person: kwame, role: "PL" }],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "The pilot lab's cassava line is meant to process 1,200 kg of roots an hour. Roots and mash wait between washing, peeling, grating and pressing, and nobody has measured where the time goes. Map the line as it works today.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "existing_process",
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
    calendarDaysAgo: 5,
    askedDaysAgo: 5,
  },
  // Its second phase holds all four screens of 03B (seededCapacity).
  {
    requestId: "IGA-2026-020",
    name: "Cassava Line with Timed Stations",
    serviceTrack: "AC-PR-A",
    workspace: "Station Timing Team 2026",
    team: [{ person: akuaMensimah, role: "PL" }],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "Stations on the cassava line do not keep the same pace, and sacks pile up before the press. Time each station and find the one that holds the line back.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "existing_process",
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
    calendarDaysAgo: 4,
    askedDaysAgo: 4,
    isAfterLinked: true,
  },
  // Its prototype fails one test when the semester ends (seededPrototype).
  {
    requestId: "IGA-2026-016",
    name: "Cassava Peeler with Sealed Chute",
    serviceTrack: "AC-PD",
    workspace: "Solar Drying Team 2026",
    team: [{ person: kwesi, role: "PL" }],
    leaderAlso: ["CA", "TE"],
    details: {
      problemStatement:
        "Peelers leak wash water at the discharge chute, and the floor stays wet and unsafe. Design a peeler whose chute stays sealed through a 20-hour washdown.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-01-04",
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
    proposedFrom: "2026-09-14",
    isAgreed: true,
    calendarDaysAgo: 15,
    askedDaysAgo: 16,
  },
  {
    requestId: "IGA-2026-017",
    name: "Gari Processing Line",
    serviceTrack: "AC-PR-B",
    workspace: "Gari Line Team 2026",
    team: [{ person: mawuli, role: "PL" }],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "Women in Techiman roast gari over open fires and lose a third of each batch to scorching and spillage. Design a line that turns fresh cassava into food-grade gari, from peeling to packing.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-05-28",
      durationWeeks: 20,
      output: "new_line",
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
    requestId: "IGA-2026-018",
    name: "Cassava Flash-Drying Kinetics",
    serviceTrack: "AC-RD",
    workspace: "Flash Drying Research Team 2026",
    team: [{ person: amaOsei, role: "PL" }],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "Sun-dried cassava mash takes 36 to 48 hours and grows mould in the rainy season, and drying with diesel costs small mills too much. Find out what it takes to dry mash safely within seconds.",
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
    askedDaysAgo: 0,
  },
]

// The line whose list of equipment is approved (seed-linked.ts).
export const seededLine = {
  requestId: "IGA-2026-014",
  leader: efua,
  analyst: mawuli,
  supervisor: mensahBonsu,
}

// The line one of whose machines started a project, and was changed afterwards
// (seed-origin.ts).
export const seededOrigin = {
  line: {
    requestId: "IGA-2026-017",
    leader: mawuli,
    analyst: mawuli,
    supervisor: mensahBonsu,
    variant: "gari" as const,
  },
  resultId: "EQ-02",
  linked: {
    form: { defenceDate: "2027-04-26", durationWeeks: "16" },
    startDate: "2027-01-04",
  },
  change: {
    reason: "The peeling bay is 200 mm shorter than on the first drawing.",
    cells: { length: 1600 },
  },
}

export type SeedScreens = {
  requestId: string
  records: {
    by: SeedPerson
    toolId: string
    values: JsonObject
    // The drawings on its canvases: the name of the two files of each in
    // public/seed-files, the scene to open again and its picture. With `cell`, the
    // canvas is in that row of the table `field`.
    drawings?: {
      field: string
      cell?: { row: number; column: string }
      picture: string
    }[]
    // Its uploaded PDFs, by the name of the file in public/seed-files.
    pdfs?: { field: string; name: string }[]
  }[]
  comment?: {
    toolId: string
    // The table and the row it is on.
    row: { field: string; key: string }
    by: SeedPerson
    body: string
    reply: { by: SeedPerson; body: string }
  }
}

// What a team fills in on the screens of the first phase, and who does it.
const firstPhase = (
  lead: SeedPerson,
  other: SeedPerson
): SeedScreens["records"] => [
  {
    by: lead,
    toolId: DESIGN_BRIEF,
    values: sampleBrief,
    drawings: [{ field: "contextDiagram", picture: "system-boundary" }],
  },
  { by: lead, toolId: LIFE_PHASE_ANALYSIS, values: sampleLifePhases },
  { by: lead, toolId: LIFE_PHASE_REQS, values: sampleLifePhaseReqs },
  { by: lead, toolId: SYSTEM_REQS, values: sampleSystemReqs },
  { by: other, toolId: ENV_REG_REQS, values: sampleEnvRegReqs },
  { by: lead, toolId: MASTER_SPEC, values: sampleSpec },
  { by: lead, toolId: PLAN_AND_STRATEGY, values: samplePlan },
  { by: lead, toolId: CYCLE_PLAN, values: sampleCycles },
]

// The same on the six screens of the second phase, from the sheet, whose last risk is
// still open.
const secondPhase = (
  by: SeedPerson,
  choice = sampleChoice
): SeedScreens["records"] => [
  {
    by,
    toolId: TRANSFORMATION,
    values: sampleTransformation,
    drawings: [{ field: "processDiagram", picture: "transformation-process" }],
  },
  {
    by,
    toolId: FUNCTION_STRUCTURE,
    values: sampleFunctions,
    drawings: [{ field: "blockDiagram", picture: "function-structure" }],
  },
  { by, toolId: MORPH_MATRIX, values: sampleMatrix },
  {
    by,
    toolId: CONCEPT_SYNTHESIS,
    values: sampleSynthesis,
    drawings: [{ field: "conceptSketches", picture: "concept-sketches" }],
  },
  { by, toolId: BELIEVE_AND_PUGH, values: choice },
  {
    by,
    toolId: ORGANS,
    values: sampleOrgans,
    drawings: [
      { field: "arrangementSketch", picture: "spatial-arrangement" },
      { field: "organSchematic", picture: "organ-structure" },
    ],
  },
]

// What eight teams have filled in on the screens of their first phase, and what
// was said about a row of two of them.
export const seededScreens: SeedScreens[] = [
  {
    requestId: "IGA-2026-006",
    records: firstPhase(esi, abena),
    comment: {
      toolId: MASTER_SPEC,
      row: { field: "specifications", key: "DS-014" },
      by: mensahBonsu,
      body: "@Abena Darkoa will this fit through a workshop door with the hopper on?",
      reply: {
        by: abena,
        body: "The hopper lifts off, and the body is 800 mm wide.",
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
  {
    requestId: "IGA-2026-010",
    records: firstPhase(efuaDarko, efuaDarko),
  },
  {
    requestId: "IGA-2026-011",
    records: firstPhase(adwoa, adwoa),
    comment: {
      toolId: LIFE_PHASE_ANALYSIS,
      row: { field: "activities", key: "9. Storage / Idle" },
      by: ingKojo,
      body: "Where does the machine stand in the rainy season? A damp store will rust the drum shaft.",
      reply: {
        by: adwoa,
        body: "@Ing. Kojo Antwi in the association's workshop, on a raised floor.",
      },
    },
  },
  {
    requestId: "IGA-2026-015",
    records: [
      {
        by: kwame,
        toolId: SCOPE_AND_SIPOC,
        values: sampleScope,
        drawings: [{ field: "boundaryDiagram", picture: "process-boundary" }],
      },
      {
        by: kwame,
        toolId: GEMBA_AND_ISSUES,
        values: sampleGemba,
        drawings: [{ field: "evidencePhotos", picture: "gemba-floor" }],
      },
      {
        by: kwame,
        toolId: PROCESS_SEQUENCE,
        values: sampleSequence,
        drawings: [{ field: "valueStreamMap", picture: "value-stream-map" }],
      },
      { by: kwame, toolId: STAKEHOLDER_REVIEW, values: sampleReview },
    ],
  },
  {
    requestId: "IGA-2026-018",
    records: [
      { by: amaOsei, toolId: PROBLEM_FILTER, values: sampleProblems },
      {
        by: amaOsei,
        toolId: STAKEHOLDER_CONTEXT,
        values: sampleContext,
        drawings: [{ field: "contextDiagram", picture: "research-context" }],
      },
      { by: amaOsei, toolId: RESEARCH_AIMS, values: sampleInquiry },
      { by: amaOsei, toolId: RESEARCH_BRIEF, values: sampleClarifications },
    ],
  },
]

// What a team filled in once its first phase was approved, which nobody signed yet.
export const seededNextScreens: SeedScreens[] = [
  { requestId: "IGA-2026-010", records: secondPhase(efuaDarko) },
]

// The same with every risk settled, so the phase can be submitted.
export const settledNextScreens = secondPhase(efuaDarko, sampleChoiceSettled)

// Who answered Yes to the release list of the second phase, which nobody signed.
export const seededNextReleases = [
  { requestId: "IGA-2026-010", releasedBy: efuaDarko },
]

export type SeedReview = {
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
  // Who approved it, after which the second phase is open.
  approved?: { by: SeedPerson; daysAgo: number }
}

const limitsSetBy = (
  by: SeedPerson,
  budgetCap = "4200"
): SeedReview["limits"] => [
  {
    by,
    limit: "budget_cap",
    value: budgetCap,
    reason: "The department pays for parts up to this amount.",
  },
  {
    by,
    limit: "max_dry_mass",
    value: "65",
    reason: "Two people must be able to lift it.",
  },
]

// How far the first phase of seven projects is: three ready to be signed, two that
// wait for their supervisor, one of them for too long, one that goes on in
// seededChange, and one that is approved.
export const seededReviews: SeedReview[] = [
  {
    requestId: "IGA-2026-006",
    limits: limitsSetBy(mensahBonsu),
    releasedBy: esi,
  },
  { requestId: "IGA-2026-018", limits: [], releasedBy: amaOsei },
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
  {
    requestId: "IGA-2026-010",
    limits: limitsSetBy(mensahBonsu, "4800"),
    releasedBy: efuaDarko,
    submitted: {
      signatures: [
        { by: efuaDarko, role: "PL" },
        { by: efuaDarko, role: "DE" },
        { by: efuaDarko, role: "AN" },
      ],
      by: efuaDarko,
      daysAgo: 6,
    },
    approved: { by: mensahBonsu, daysAgo: 4 },
  },
  // Its limits are as they start.
  { requestId: "IGA-2026-015", limits: [], releasedBy: kwame },
]

type SeedChange = {
  requestId: string
  // Asks, edits, signs and submits.
  student: SeedPerson
  roles: SigningRole[]
  // Approves.
  supervisor: SeedPerson
  // The second phase, approved before the change. It used what the change altered.
  next: SeedScreens["records"]
  // The approved change to the first phase, and the answers it changed on one
  // screen. The rest of that screen stays.
  changed: {
    reason: string
    screens: string[]
    affectedIds: string
    edit: { toolId: string; values: JsonObject }
  }
  // The request that waits, on the first phase again.
  waiting: {
    reason: string
    screens: string[]
    affectedIds: string
    daysAgo: number
  }
}

// A project whose first phase was changed after it was approved, and may change
// again.
export const seededChange: SeedChange = {
  requestId: "IGA-2026-008",
  student: nanaYaa,
  roles: ["PL", "DE", "AN"],
  supervisor: mensahBonsu,
  next: secondPhase(nanaYaa, sampleChoiceSettled),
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
    reason: "The workshop can only bend sheets up to 1,000 mm.",
    screens: [MASTER_SPEC],
    affectedIds: "DS-014",
    daysAgo: 1,
  },
}

// A prototype whose washdown test failed, at the target date of its phase, with the
// team's texts. What the team filled in is in peeler-answers.ts and
// samples/prototype.ts.
export const seededPrototype = {
  requestId: "IGA-2026-016",
  student: kwesi,
  supervisor: mensahBonsu,
  phase: "02F",
  approvedDaysAgo: 5,
  explained: {
    testId: "TST-06",
    why: "The chute lip has no seal.",
    next: "Add a food-grade gasket and repeat the 20-hour wash.",
  },
} as const satisfies SeedPrototype

// A line whose stations were timed: its first phase is approved with no screens, and
// the second, open, holds all four screens of 03B (seed-capacity.ts).
export const seededCapacity = {
  requestId: "IGA-2026-020",
  student: akuaMensimah,
  supervisor: mensahBonsu,
  phase: "03B",
  approvedDaysAgo: 3,
} as const

type SeedPrototype = {
  requestId: string
  student: SeedPerson
  supervisor: SeedPerson
  phase: "02F"
  // The last phase before it was approved this many working days ago.
  approvedDaysAgo: number
  explained: { testId: string; why: string; next: string }
}

type SeedResearch = {
  requestId: string
  // Fills in, signs for these roles and submits.
  student: SeedPerson
  supervisor: SeedPerson
  // The phase with the result. The ones before it were approved with no submission,
  // the last of them this many working days ago.
  phase: "04E"
  approvedDaysAgo: number
  screens: { toolId: string; values: JsonObject }[]
  submitted: { roles: SigningRole[]; daysAgo: number }
  // Left out while the supervisor has not decided.
  thesisOnly?: {
    reason: string
    daysAgo: number
    // The chapter the team started since.
    chapter: { toolId: string; values: JsonObject }
  }
}

export const seededResearch: SeedResearch[] = [
  {
    requestId: "IGA-2026-012",
    student: kwesi,
    supervisor: mensahBonsu,
    phase: "04E",
    approvedDaysAgo: 5,
    screens: feasibilityAnswers(
      "Insufficient Evidence to Conclude",
      "Two rainy weeks left only three usable drying runs."
    ),
    submitted: { roles: ["PL", "DE", "AN"], daysAgo: 1 },
  },
  {
    requestId: "IGA-2026-013",
    student: kwesi,
    supervisor: mensahBonsu,
    phase: "04E",
    approvedDaysAgo: 5,
    screens: feasibilityAnswers(
      "Not Currently Feasible",
      "The peels of one processor give a tenth of the gas the dryer needs."
    ),
    submitted: { roles: ["PL", "DE", "AN"], daysAgo: 3 },
    thesisOnly: {
      reason: "The numbers are clear. Write it up.",
      daysAgo: 2,
      chapter: {
        toolId: "04H-CH-01",
        values: {
          sections: [
            {
              heading: "What this research covers",
              text: "Whether the biogas from one processor's own peels can dry the rest of them into animal feed. The research ends with the feasibility of the idea: nothing was built or tested.",
            },
          ],
        },
      },
    },
  },
]

// For the samples with a file of their own (samples/).
export {
  abena,
  adwoa,
  akosua,
  akua,
  ama,
  amaOsei,
  efua,
  efuaDarko,
  esi,
  ingKojo,
  kofi,
  kojo,
  kwaku,
  kwame,
  kwesi,
  mawuli,
  mensahBonsu,
  nanaYaa,
  selorm,
  yaa,
  yaw,
  atKnust,
  firstPhase,
  limitsSetBy,
  secondPhase,
}
