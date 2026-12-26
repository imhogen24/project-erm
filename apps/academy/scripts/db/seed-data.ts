import type { PlanKey } from "@/db/plans"
import type { PersonDetails } from "@/lib/account-details"
import { universities, universityName } from "@/lib/universities"

type SeedPerson = {
  name: string
  email: string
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
