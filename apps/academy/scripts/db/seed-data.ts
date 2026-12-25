import type { PlanKey } from "@/db/plans"

type SeedPerson = { name: string; email: string }

type SeedWorkspace = {
  name: string
  plan: PlanKey
  owner: SeedPerson
  members: SeedPerson[]
}

// The team in the sample charter (workbook 01, AC0-02).
const kwaku = { name: "Kwaku Boateng", email: "kwaku.boateng@example.com" }

const esi = { name: "Esi Mansah", email: "esi.mansah@example.com" }

export const seededPeople: SeedPerson[] = [kwaku, esi]

// One workspace on each plan.
export const seededWorkspaces: SeedWorkspace[] = [
  {
    name: "KNUST MechEng Capstone 2026",
    plan: "academy_free",
    owner: kwaku,
    members: [esi],
  },
  {
    name: "KNUST Cassava Line 2026",
    plan: "capstone_pro",
    owner: esi,
    members: [kwaku],
  },
  {
    name: "KNUST Solar Drying Lab",
    plan: "studio_ai",
    owner: kwaku,
    members: [esi],
  },
]
