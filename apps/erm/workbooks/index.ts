// Each tool is checked against the ERM's app definition as it is defined, so
// the definition loads first.
import "@/server/app-definition"

import type { ToolRegistry } from "@imhogen/engine/tools/registry"
import { assertWorkflowMaps } from "@imhogen/engine/workflow/check"
import { workflowMaps } from "@/server/workflow/maps"

import { d11 } from "./wb01/tools/d1-1"
import { d110 } from "./wb01/tools/d1-10"
import { d111 } from "./wb01/tools/d1-11"
import { d112 } from "./wb01/tools/d1-12"
import { d113 } from "./wb01/tools/d1-13"
import { d114 } from "./wb01/tools/d1-14"
import { d115 } from "./wb01/tools/d1-15"
import { d116 } from "./wb01/tools/d1-16"
import { d12 } from "./wb01/tools/d1-2"
import { d13 } from "./wb01/tools/d1-3"
import { d14 } from "./wb01/tools/d1-4"
import { d15 } from "./wb01/tools/d1-5"
import { d16 } from "./wb01/tools/d1-6"
import { d17 } from "./wb01/tools/d1-7"
import { d18 } from "./wb01/tools/d1-8"
import { d19 } from "./wb01/tools/d1-9"
import { t3d13a } from "./wb01/tools/t3-d1-3a"
import { t3d115a } from "./wb01/tools/t3-d1-15a"
import { t3d18a } from "./wb01/tools/t3-d1-8a"
import { d21 } from "./wb02/tools/d2-1"
import { d22 } from "./wb02/tools/d2-2"
import { d23 } from "./wb02/tools/d2-3"
import { d24 } from "./wb02/tools/d2-4"
import { d25 } from "./wb02/tools/d2-5"
import { d26 } from "./wb02/tools/d2-6"
import { d27 } from "./wb02/tools/d2-7"
import { d28 } from "./wb02/tools/d2-8"
import { d29 } from "./wb02/tools/d2-9"
import { d210 } from "./wb02/tools/d2-10"
import { d211 } from "./wb02/tools/d2-11"
import { d212 } from "./wb02/tools/d2-12"
import { d213 } from "./wb02/tools/d2-13"
import { d214 } from "./wb02/tools/d2-14"
import { t3d22a } from "./wb02/tools/t3-d2-2a"
import { d31 } from "./wb03/tools/d3-1"
import { d32 } from "./wb03/tools/d3-2"
import { d33 } from "./wb03/tools/d3-3"
import { d34 } from "./wb03/tools/d3-4"
import { d35 } from "./wb03/tools/d3-5"
import { d36 } from "./wb03/tools/d3-6"
import { d37 } from "./wb03/tools/d3-7"
import { d38 } from "./wb03/tools/d3-8"
import { d39 } from "./wb03/tools/d3-9"
import { d310 } from "./wb03/tools/d3-10"
import { d311 } from "./wb03/tools/d3-11"
import { d41 } from "./wb04/tools/d4-1"
import { d42 } from "./wb04/tools/d4-2"
import { d43 } from "./wb04/tools/d4-3"
import { d44 } from "./wb04/tools/d4-4"
import { d45 } from "./wb04/tools/d4-5"
import { d46 } from "./wb04/tools/d4-6"
import { d47 } from "./wb04/tools/d4-7"
import { d48 } from "./wb04/tools/d4-8"
import { t3d48a } from "./wb04/tools/t3-d4-8a"
import { p11 } from "./wb05/tools/p1-1"
import { p12 } from "./wb05/tools/p1-2"
import { p13 } from "./wb05/tools/p1-3"
import { p14 } from "./wb05/tools/p1-4"
import { p15 } from "./wb05/tools/p1-5"
import { p16 } from "./wb05/tools/p1-6"
import { p21 } from "./wb05/tools/p2-1"
import { p22 } from "./wb05/tools/p2-2"
import { p3a1 } from "./wb05/tools/p3a-1"
import { p3a2 } from "./wb05/tools/p3a-2"
import { p3a3 } from "./wb05/tools/p3a-3"
import { p3b1 } from "./wb05/tools/p3b-1"
import { p3b2 } from "./wb05/tools/p3b-2"
import { p3b3 } from "./wb05/tools/p3b-3"
import { p41a } from "./wb05/tools/p4-1a"
import { p41b } from "./wb05/tools/p4-1b"
import { p42a } from "./wb05/tools/p4-2a"
import { p42b } from "./wb05/tools/p4-2b"
import { p43 } from "./wb05/tools/p4-3"
import { p44a } from "./wb05/tools/p4-4a"
import { p44b } from "./wb05/tools/p4-4b"
import { p45a } from "./wb05/tools/p4-5a"
import { p45b } from "./wb05/tools/p4-5b"
import { p5a1 } from "./wb05/tools/p5a-1"
import { p5a2 } from "./wb05/tools/p5a-2"
import { p5a3 } from "./wb05/tools/p5a-3"
import { p5a4 } from "./wb05/tools/p5a-4"
import { p5a5 } from "./wb05/tools/p5a-5"
import { p5b1 } from "./wb05/tools/p5b-1"
import { p5b2 } from "./wb05/tools/p5b-2"
import { p61 } from "./wb05/tools/p6-1"
import { p62 } from "./wb05/tools/p6-2"
import { d651 } from "./wb06/tools/d6-5-1"
import { d652a } from "./wb06/tools/d6-5-2a"
import { d652 } from "./wb06/tools/d6-5-2"
import { d653 } from "./wb06/tools/d6-5-3"
import { d654 } from "./wb06/tools/d6-5-4"
import { d61 } from "./wb06/tools/d6-1"
import { d62 } from "./wb06/tools/d6-2"
import { d63 } from "./wb06/tools/d6-3"
import { d64 } from "./wb06/tools/d6-4"
import { d65 } from "./wb06/tools/d6-5"
import { d66 } from "./wb06/tools/d6-6"
import { d67 } from "./wb06/tools/d6-7"
import { d68 } from "./wb06/tools/d6-8"
import { d69 } from "./wb06/tools/d6-9"
import { d610 } from "./wb06/tools/d6-10"
import { d611 } from "./wb06/tools/d6-11"
import { d71 } from "./wb07/tools/d7-1"
import { d72 } from "./wb07/tools/d7-2"
import { d73 } from "./wb07/tools/d7-3"
import { d74 } from "./wb07/tools/d7-4"
import { d75 } from "./wb07/tools/d7-5"
import { d76 } from "./wb07/tools/d7-6"
import { d77 } from "./wb07/tools/d7-7"
import { d81 } from "./wb08/tools/d8-1"
import { d82 } from "./wb08/tools/d8-2"
import { d83 } from "./wb08/tools/d8-3"
import { d84 } from "./wb08/tools/d8-4"
import { d85 } from "./wb08/tools/d8-5"
import { d86 } from "./wb08/tools/d8-6"
import { d91 } from "./wb09/tools/d9-1"
import { d92 } from "./wb09/tools/d9-2"
import { d93 } from "./wb09/tools/d9-3"
import { d94 } from "./wb09/tools/d9-4"
import { d95 } from "./wb09/tools/d9-5"
import { d96 } from "./wb09/tools/d9-6"
import { d97 } from "./wb09/tools/d9-7"
import { d98 } from "./wb09/tools/d9-8"
import { d101 } from "./wb10/tools/d10-1"
import { d102 } from "./wb10/tools/d10-2"
import { d103 } from "./wb10/tools/d10-3"
import { d104 } from "./wb10/tools/d10-4"
import { d105 } from "./wb10/tools/d10-5"
import { d106 } from "./wb10/tools/d10-6"
import { dispatchWaybill } from "./wb11/tools/d11-1"
import { postTransitInspection } from "./wb11/tools/d11-2"
import { siteAcceptance } from "./wb11/tools/d11-3"
import { handoverCertificate } from "./wb11/tools/d11-4"
import { finalBilling } from "./wb11/tools/d11-5"
import { trainingSyllabus } from "./wb12/tools/d12-1"
import { competencyLog } from "./wb12/tools/d12-2"
import { supportTracker } from "./wb12/tools/d12-3"
import { finalOperationalAudit } from "./wb12/tools/d12-4"
import { projectLedgerClosure } from "./wb12/tools/d12-5"
import { contentFeed } from "./wb13/tools/mds-1-1"
import { assetMarketingBrief } from "./wb13/tools/mds-1-2"
import { visualContentManifest } from "./wb13/tools/mds-1-3"
import { rndD11 } from "./wb14/tools/rnd-d1-1"
import { rndD12 } from "./wb14/tools/rnd-d1-2"
import { rndD13 } from "./wb14/tools/rnd-d1-3"

// The one file that lists every tool definition from every workbook.
export const allTools = [
  d11,
  d12,
  d13,
  t3d13a,
  d14,
  d15,
  d16,
  d17,
  d18,
  t3d18a,
  d19,
  d110,
  d111,
  d112,
  d113,
  d114,
  d115,
  t3d115a,
  d116,
  d21,
  d22,
  t3d22a,
  d23,
  d24,
  d25,
  d26,
  d27,
  d28,
  d29,
  d210,
  d211,
  d212,
  d213,
  d214,
  d31,
  d32,
  d33,
  d34,
  d35,
  d36,
  d37,
  d38,
  d39,
  d310,
  d311,
  d41,
  d42,
  d43,
  d44,
  d45,
  d46,
  d47,
  d48,
  t3d48a,
  p11,
  p12,
  p13,
  p14,
  p15,
  p16,
  p21,
  p22,
  p3a1,
  p3a2,
  p3a3,
  p3b1,
  p3b2,
  p3b3,
  p41a,
  p41b,
  p42a,
  p42b,
  p43,
  p44a,
  p44b,
  p45a,
  p45b,
  p5a1,
  p5a2,
  p5a3,
  p5a4,
  p5a5,
  p5b1,
  p5b2,
  p61,
  p62,
  d651,
  d652a,
  d652,
  d653,
  d654,
  d61,
  d62,
  d63,
  d64,
  d65,
  d66,
  d67,
  d68,
  d69,
  d610,
  d611,
  d71,
  d72,
  d73,
  d74,
  d75,
  d76,
  d77,
  d82,
  d83,
  d81,
  d84,
  d85,
  d86,
  d91,
  d92,
  d93,
  d94,
  d95,
  d96,
  d97,
  d98,
  d101,
  d102,
  d103,
  d104,
  d105,
  // D11.1 before D10.6, whose first check waits on its waybill.
  dispatchWaybill,
  d106,
  postTransitInspection,
  siteAcceptance,
  handoverCertificate,
  finalBilling,
  trainingSyllabus,
  competencyLog,
  supportTracker,
  finalOperationalAudit,
  projectLedgerClosure,
  contentFeed,
  assetMarketingBrief,
  visualContentManifest,
  rndD11,
  rndD12,
  rndD13,
]

// Fails when a workflow rule names a tool, field or option that is not
// registered, so a typo in the map stops the app from starting.
export function registerAllTools(registry: ToolRegistry) {
  for (const tool of allTools) {
    registry.registerTool(tool)
  }

  assertWorkflowMaps(workflowMaps, registry.listTools())
}
