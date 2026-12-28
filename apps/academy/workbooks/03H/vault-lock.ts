import { defineTool } from "@imhogen/engine/tools/define-tool"

import { VAULT_LOCK } from "@/lib/tool-id"

import { hoursTotalFields } from "../closing-tables"
import {
  customMachinesTable,
  effortTable,
  vaultChecklistTable,
} from "./vault-tables"

// P8.3: what is ready for closing, what became of each custom machine, and the hours the
// team really worked. What it works out is in lib/vault-lock.ts, and which rows a route
// does not need in lib/needed-rows.ts.
export const vaultLock = defineTool({
  id: VAULT_LOCK,
  name: "Portfolio & Vault Lock",
  workbook: "03H",
  tier: "both",
  fields: [
    vaultChecklistTable,
    customMachinesTable,
    effortTable,
    ...hoursTotalFields,
  ],
})
