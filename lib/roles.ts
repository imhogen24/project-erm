import { getDatabase } from "@/server/database"
import { hubAccessOf } from "@/server/fabrication/hub"
import { companyRolesOf } from "@/server/permissions/permissions"

// Only a company-wide IT/Admin gives access, so only they see the invite page.
export async function isItAdmin(personId: string) {
  return (await companyRolesOf(getDatabase(), personId)).includes("IT/Admin")
}

// Whether the person's company roles open the fabrication page (D8), so the
// menu offers it.
export async function seesFabrication(personId: string) {
  return (await hubAccessOf(getDatabase(), personId)) !== undefined
}
