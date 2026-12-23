import {
  BILL_OF_MATERIALS,
  DELIVERY_TRANSMITTAL,
  YES,
  yesNo,
} from "@/lib/delivery-transmittal"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const dispatch = "1.0 Dispatch metadata"

const contents = "2.0 Technical Data Package (TDP) contents"

const script = "3.0 Standard transmittal script"

const tracking = "4.0 Dispatch tracking"

const whenSent = "Filled in when the package is sent"

// D6.1, Client Delivery Transmittal, Workbook 6 Tier 1, the first tool of
// each client review round in the Client feedback folder. Round 1 opens
// once D6.5.4 locks. The PM lists the package's files, starting on the
// sheet's three, attaches each, marks each QA verified and checks the email.
// Send is the PM's submit: it checks what Submit would, emails the client
// the script with every attached file, and locks D6.1
// (server/review/delivery-transmittal.ts). The client reads it on their
// dashboard, and the first time they open it, TDP Access Confirmed is set.
export const d61 = defineTool({
  id: DELIVERY_TRANSMITTAL,
  name: "Client Delivery Transmittal",
  workbook: "wb06",
  tier: 1,
  withoutSubmit: true,
  clientOpenedAs: "accessConfirmed",
  freezesOnceSet: {
    field: "dateSent",
    fields: ["sentTo", "tdp", "script"],
  },
  submitWhen: [
    {
      field: "tdp",
      column: "qaVerified",
      is: YES,
      namesRows: true,
      message: "Mark every file Internal QA Verified Yes before sending",
    },
  ],
  fields: [
    {
      key: "sentBy",
      label: "Sent By (Project Manager)",
      type: "text",
      systemFilled: true,
      section: dispatch,
    },
    {
      key: "dateSent",
      label: "Date Sent",
      type: "date",
      systemFilled: true,
      systemNote: whenSent,
      section: dispatch,
    },
    {
      key: "projectClient",
      label: "Project / Client Name",
      type: "text",
      systemFilled: true,
      section: dispatch,
    },
    {
      key: "sentTo",
      label: "Sent To (Client Rep)",
      type: "email",
      required: true,
      section: dispatch,
    },
    {
      key: "tdp",
      label: "Technical Data Package (TDP) contents",
      type: "table",
      required: true,
      confirmRemove: true,
      keptRows: { locked: ["description"] },
      rowName: { column: "description", fallback: "File" },
      section: contents,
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
          requiredWith: "attachment",
        },
        {
          key: "attachment",
          label: "Secure Link / Attachment",
          type: "fileLink",
          requiredUnless: { column: "description", is: BILL_OF_MATERIALS },
        },
        {
          key: "qaVerified",
          label: "Internal QA Verified?",
          type: "select",
          options: yesNo,
          required: true,
        },
      ],
    },
    {
      key: "script",
      label: "Standard Transmittal Script",
      type: "longText",
      required: true,
      section: script,
    },
    {
      key: "emailSent",
      label: "Link to Sent Email",
      type: "text",
      systemFilled: true,
      systemNote: whenSent,
      section: tracking,
    },
    {
      key: "accessConfirmed",
      label: "TDP Access Confirmed?",
      type: "text",
      systemFilled: true,
      systemNote: "Filled in when the client first opens the package",
      section: tracking,
    },
  ],
})
