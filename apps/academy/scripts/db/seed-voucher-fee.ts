import type { Database } from "@/db"
import { toolIdOf } from "@/lib/tool-id"

import { VOUCHER_PROJECT, voucherLead } from "./samples/rdp-450"
import { seedToLastPhase } from "./seed-closing-fee"
import type { IdOf } from "./seed-supervisors"

// Brings Cassava Grater with Tilting Hopper to its last phase, with one chapter written so
// there is a thesis to export. Nobody has started its payment.
export async function seedVoucherFee(
  database: Database,
  idOf: IdOf
): Promise<void> {
  await seedToLastPhase(database, idOf, {
    requestId: VOUCHER_PROJECT,
    leader: voucherLead,
    records: [
      {
        by: voucherLead,
        toolId: toolIdOf("02G", "CH-02"),
        values: {
          sections: [
            {
              heading: "Summary",
              text: "A cassava grater whose hopper tilts to the ground, so nobody lifts a sack above the shoulder to fill it.",
            },
          ],
          pages: 2,
        },
      },
    ],
  })
}
