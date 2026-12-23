import {
  FAIL,
  VAULT_LOCK,
  YES,
  checkStatuses,
  vaultChecks,
  yesNo,
} from "@/lib/vault-lock"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Archival metadata"

const clearance = "3.0 Obsolescence clearance"

const authorization = "4.0 Lock authorization"

// D10.4, Digital Archiving & Vault Lock Record, Workbook 10 on both tiers.
// It opens when D10.3 locks. CR records which IT administrator archived the
// project's CAD and that each of the four server and PDM steps passed, and
// that local copies are gone. The Head of Engineering signs, which approves
// and locks it, records the project's archive as locked
// (server/documentation/vault-lock.ts) and tells the LE.
export const d104 = defineTool({
  id: VAULT_LOCK,
  name: "Digital Archiving & Vault Lock Record",
  workbook: "wb10",
  tier: "both",
  signInTurn: { order: ["heSignature"], approves: "heSignature" },
  submitWhen: [
    {
      field: "checks",
      noRow: { status: FAIL },
      namedBy: ["task"],
      message: "A failed step must pass or be N/A before submitting",
    },
    {
      field: "localCopiesDeleted",
      is: YES,
      message: "Answer Yes once every local copy is deleted",
    },
    {
      field: "vaultClosed",
      is: YES,
      message: "Answer Yes once the vault is closed and secured",
    },
  ],
  announcesOnLock: {
    notifies: ["LE"],
    message: "The project's CAD is archived and read-only",
  },
  fields: [
    {
      key: "itAdmin",
      label: "Executing IT / Server Admin",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["IT/Admin"] },
      section: metadata,
    },
    {
      key: "referencePackage",
      label: "Reference Package",
      type: "pdfPreview",
      source: { tool: "D10.3" },
      section: metadata,
    },
    {
      key: "dateExecuted",
      label: "Date Executed",
      type: "date",
      required: true,
      notFuture: true,
      section: metadata,
    },
    {
      key: "projectName",
      label: "Project / Machine Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "checks",
      label: "2.0 Server & PDM lock checklist",
      type: "table",
      required: true,
      fixedRows: vaultChecks,
      onlyFixedRows: true,
      columns: [
        {
          key: "task",
          label: "Task / Action Item",
          type: "text",
          required: true,
        },
        { key: "assignee", label: "Assignee", type: "text" },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: checkStatuses,
          tones: { Pass: "good", Fail: "bad" },
          required: true,
        },
      ],
    },
    {
      key: "localCopiesDeleted",
      label:
        "Have all local copies of the project files been deleted from individual engineers' workstations?",
      type: "select",
      options: yesNo,
      required: true,
      section: clearance,
    },
    {
      key: "vaultClosed",
      label:
        "Is the digital vault for this project formally closed and secured?",
      type: "select",
      options: yesNo,
      required: true,
      section: authorization,
    },
    {
      key: "heSignature",
      label: "Head of R&D / Engineering Signature",
      type: "signature",
      signedBy: ["HE"],
      section: authorization,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Head of Engineering signs",
      section: authorization,
    },
  ],
})
