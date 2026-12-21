import { getDatabase } from "@/server/database"
import { hubAccessOf } from "@/server/fabrication/hub"
import { seesDeliveryHub } from "@/server/delivery/delivery-hub"
import { seesArchiveHub } from "@/server/documentation/archive-hub"
import { seesQualityHub } from "@/server/quality/hub"
import { seesSupportHub } from "@/server/support/support-hub"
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

// Whether the person's company roles open the quality page (D9), so the
// menu offers it.
export async function seesQuality(personId: string) {
  return seesQualityHub(getDatabase(), personId)
}

// Whether the person's company roles open the archive page (D10), so the
// menu offers it.
export async function seesArchive(personId: string) {
  return seesArchiveHub(getDatabase(), personId)
}

// Whether the person's company roles open the delivery page (D11), so the
// menu offers it.
export async function seesDelivery(personId: string) {
  return seesDeliveryHub(getDatabase(), personId)
}

// Whether the person's company roles open the support page (D12), so the
// menu offers it.
export async function seesSupport(personId: string) {
  return seesSupportHub(getDatabase(), personId)
}
