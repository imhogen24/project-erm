import type { WorkbookMap } from "@imhogen/engine/workflow/map"

import { wb01 } from "./wb01"
import { wb02 } from "./wb02"
import { wb03 } from "./wb03"
import { wb04 } from "./wb04"
import { wb05 } from "./wb05"
import { wb06 } from "./wb06"
import { wb07 } from "./wb07"
import { wb08 } from "./wb08"
import { wb09 } from "./wb09"
import { wb10 } from "./wb10"
import { wb11 } from "./wb11"
import { wb12 } from "./wb12"
import { wb13 } from "./wb13"
import { wb14 } from "./wb14"

// One map per workbook, which the app definition hands the engine. A workbook
// with no map yet opens none of its tools.
export const workflowMaps: readonly WorkbookMap[] = [
  wb01,
  wb02,
  wb03,
  wb04,
  wb05,
  wb06,
  wb07,
  wb08,
  wb09,
  wb10,
  wb11,
  wb12,
  wb13,
  wb14,
]
