import { YES, yesNo } from "@/lib/delivery-transmittal"
import {
  NATIVE_CAD_ASSEMBLY,
  REVISED_TDP,
  revisedFiles,
} from "@/lib/revised-tdp"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Package metadata"

const inventory = "2.0 Revised file inventory"

const obsolescence = "3.0 Obsolescence check"

const routing = "4.0 Routing"

// D6.8, Revised Technical Data Package, Workbook 6 Tier 1, in the Client
// feedback folder, once per review round after that round's D6.7 locks. It
// starts on the round's next version (v2.0 in round 1) and the sheet's four
// files, each on that version (server/review/revised-tdp.ts). The AE
// uploads each file, confirms the previous package's files are archived,
// signs and submits, which locks D6.8. The client reads it without the
// Native CAD Assembly row (`internalRows`); the LD checks the
// package in D6.9, where a Fail sends D6.8 back to the AE.
export const d68 = defineTool({
  id: REVISED_TDP,
  name: "Revised Technical Data Package",
  workbook: "wb06",
  tier: 1,
  locksOnSubmit: true,
  writers: ["AE"],
  fills: { "Previous Package": "system" },
  submitNeeds: [
    {
      field: "aeSignature",
      message: "Sign as the Assigned Engineer before submitting",
    },
  ],
  submitWhen: [
    {
      field: "archived",
      is: YES,
      message:
        "Answer Yes once the previous package's files are in the Archive folder",
    },
    {
      field: "readyForQa",
      is: YES,
      message: "Answer Yes once the revised package is ready for QA sign-off",
    },
  ],
  fields: [
    {
      key: "compiledBy",
      label: "Compiled By",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "compilationDate",
      label: "Compilation Date",
      type: "date",
      systemFilled: true,
      systemNote: "The day the record was started",
      section: metadata,
    },
    {
      key: "newVersion",
      label: "New Package Version",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "previousPackage",
      label: "Previous Package",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "files",
      label: inventory,
      type: "table",
      required: true,
      confirmRemove: true,
      fixedRows: revisedFiles.map((description) => ({ description })),
      internalRows: { column: "description", is: [NATIVE_CAD_ASSEMBLY] },
      rowName: { column: "description", fallback: "File" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "description",
          label: "Document / File Description",
          type: "text",
          required: true,
        },
        {
          key: "format",
          label: "File Format",
          type: "text",
          required: true,
          placeholders: ["PDF", "Excel/CSV", "JPG", ".iam / .ipt"],
        },
        {
          key: "file",
          label: "Link to Vault / Server",
          type: "fileLink",
          required: true,
        },
        {
          key: "version",
          label: "Version Number",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "archived",
      label:
        'Have all older [Previous Package] files been moved to the "Archive" folder to prevent manufacturing errors?',
      type: "select",
      required: true,
      options: yesNo,
      section: obsolescence,
    },
    {
      key: "readyForQa",
      label: "Is the Revised TDP ready for internal QA Sign-off (D6.9)?",
      type: "select",
      required: true,
      options: yesNo,
      section: routing,
    },
    {
      key: "aeSignature",
      label: "Signature",
      type: "signature",
      signedBy: ["AE"],
      section: routing,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Assigned Engineer signs",
      section: routing,
    },
  ],
})
