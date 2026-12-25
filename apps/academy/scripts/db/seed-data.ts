import type { PlanKey } from "@/db/plans"

type SeedPerson = {
  name: string
  email: string
  // Not stored yet, so it is only for the accounts doc.
  who: "Student" | "Lecturer"
}

type SeedWorkspace = {
  name: string
  plan: PlanKey
  owner: SeedPerson
  members: SeedPerson[]
}

// The team and the lecturer in the sample charter (workbook 01, AC0-02 and
// AC0-03). Their addresses end in .example, a reserved ending that never
// receives mail.
const kwaku: SeedPerson = {
  name: "Kwaku Boateng",
  email: "student.lead@university.example",
  who: "Student",
}

const esi: SeedPerson = {
  name: "Esi Mansah",
  email: "design.lead@university.example",
  who: "Student",
}

// In no workspace, to see what that looks like.
const yaw: SeedPerson = {
  name: "Yaw Frimpong",
  email: "analysis.eng@university.example",
  who: "Student",
}

const mensahBonsu: SeedPerson = {
  name: "Dr. K. Mensah-Bonsu",
  email: "supervisor.cl3@university.example",
  who: "Lecturer",
}

export const seededPeople: SeedPerson[] = [kwaku, esi, yaw, mensahBonsu]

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
