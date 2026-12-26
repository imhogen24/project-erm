import type { PlanKey } from "@/db/plans"
import type { ServiceTrack } from "@/db/schema"
import type { TeamKind } from "@/db/supervisor-lists"
import type { PersonDetails } from "@/lib/account-details"
import { universities, universityName } from "@/lib/universities"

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
]

// Everyone's, on a local database only.
export const SEED_PASSWORD = "password"

export const seededWorkspaces: SeedWorkspace[] = [
  {
    name: "KNUST MechEng Capstone 2026",
    plan: "academy_free",
    owner: kwaku,
    members: [esi],
  },
  {
    name: "Cassava Processing Group 2026",
    plan: "capstone_pro",
    owner: esi,
    members: [],
  },
  {
    name: "Mensah-Bonsu Capstone Teams 2026",
    plan: "academy_free",
    owner: mensahBonsu,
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
  // The first one leads the project, and asks for the supervisor.
  team: [
    { person: SeedPerson; role: "PL" },
    ...{ person: SeedPerson; role: "DE" }[],
  ]
  teamKind: TeamKind
  group?: keyof typeof seededGroups
  supervisor: { name: string; email: string; phone?: string }
  // How many working days ago they asked.
  askedDaysAgo: number
}

export const seededProjects: SeedProject[] = [
  {
    requestId: "IGA-2026-001",
    name: "Automated Cassava Peeler & Grater Prototype",
    serviceTrack: "AC-PD",
    team: [
      { person: kwaku, role: "PL" },
      { person: esi, role: "DE" },
    ],
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: mensahBonsu.name,
      email: mensahBonsu.email,
      phone: "+233 50 123 4567",
    },
    askedDaysAgo: 0,
  },
  {
    requestId: "IGA-2026-002",
    name: "Cassava Flour Line, 1,000 kg/hr",
    serviceTrack: "AC-PR-B",
    team: [{ person: abena, role: "PL" }],
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: "Dr. Efua Quaye",
      email: "efua.quaye@university.example",
    },
    askedDaysAgo: 3,
  },
  {
    requestId: "IGA-2026-003",
    name: "Solar-Biomass Flash Dryer",
    serviceTrack: "AC-RD",
    team: [{ person: kofi, role: "PL" }],
    teamKind: "student_association",
    group: "mechEngAssociation",
    supervisor: {
      name: "Ing. Kwabena Ofori",
      email: "k.ofori@drytech.example",
    },
    askedDaysAgo: 1,
  },
  {
    requestId: "IGA-2026-004",
    name: "Bench-Top Meat Slicer",
    serviceTrack: "AC-PD",
    team: [{ person: esi, role: "PL" }],
    teamKind: "independent",
    supervisor: { name: "Ing. Adwoa Badu", email: "a.badu@slicers.example" },
    askedDaysAgo: 1,
  },
  {
    requestId: "IGA-2026-005",
    name: "Workshop Layout Improvement",
    serviceTrack: "AC-PR-A",
    team: [{ person: abena, role: "PL" }],
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: { name: "Dr. Nana Adjei", email: "n.adjei@mail.example" },
    askedDaysAgo: 6,
  },
]
