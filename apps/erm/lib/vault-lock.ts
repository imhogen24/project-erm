// D10.4, Digital Archiving & Vault Lock Record: CR records that IT archived
// the project's CAD, locked it and made it read-only, and the Head of
// Engineering signs to close the vault.
export const VAULT_LOCK = "D10.4"

export { FAIL, PASS, YES, checkStatuses, yesNo } from "@/lib/tooling-checklist"

// The sheet's four checklist rows, each the IT administrator's.
export const vaultChecks = [
  'Have all native 3D files (.iam,.ipt) been moved to the "Archived Projects" server drive?',
  'Has the PDM (Product Data Management) state for this project been set to "Released/Locked"?',
  "Have editing permissions been revoked for all drafting engineers (Read-Only access only)?",
  "Has a copy of the Approved Client TDP (D10.3) been saved in the permanent Client Vault?",
].map((task) => ({ task, assignee: "Admin" }))
