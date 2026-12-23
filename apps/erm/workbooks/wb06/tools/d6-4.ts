import {
  CLIENT_FEEDBACK,
  authorization,
  priorities,
} from "@/lib/client-feedback"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Project & client metadata"

const requests = "2.0 Formal revision requests"

const authorized = "3.0 Client authorization"

const signOff = "Sign-off"

// D6.4, Client Feedback Form, Workbook 6 Tier 1, in the Client feedback
// folder, once per review round after that round's D6.3 locks, when the
// client is emailed that it waits on their dashboard. The client lists each
// change they want, saves and comes back, then signs and submits, which
// locks D6.4 and tells the PM. 1.0's names and dates are filled by the app
// (server/review/client-feedback.ts). Nobody approves it.
export const d64 = defineTool({
  id: CLIENT_FEEDBACK,
  name: "Client Feedback Form",
  workbook: "wb06",
  tier: 1,
  locksOnSubmit: true,
  tellsClientOnOpen: true,
  announcesOnLock: {
    notifies: ["PM"],
    message: "the client signed their revision requests",
  },
  fields: [
    {
      key: "projectName",
      label: "Project Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "clientOrganization",
      label: "Client Organization",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "signatory",
      label: "Authorized Client Signatory",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "dispatchedDate",
      label: "Form Dispatched Date",
      type: "date",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "returnedDate",
      label: "Form Returned Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the client signs",
      section: metadata,
    },
    {
      key: "projectManager",
      label: "IMHOGEN Project Manager",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "requests",
      label: requests,
      type: "table",
      startsWithRow: true,
      rowName: { column: "sn", fallback: "Request" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "module",
          label: "Design Module / Reference Drawing",
          type: "text",
          required: true,
          placeholders: ["e.g. Heating Chamber"],
        },
        {
          key: "change",
          label: "Specific Change Requested",
          type: "longText",
          required: true,
          placeholders: ["e.g. Increase chamber volume by 15%"],
        },
        {
          key: "reason",
          label: "Reason / Business Justification",
          type: "longText",
          required: true,
          placeholders: ["e.g. Need higher throughput per batch"],
        },
        {
          key: "priority",
          label: "Priority",
          type: "select",
          required: true,
          options: priorities,
        },
      ],
    },
    {
      key: "authorization",
      label: authorized,
      type: "instruction",
      content: authorization,
      section: authorized,
    },
    {
      key: "clientSignature",
      label: "Client Signature",
      type: "signature",
      signedBy: ["Client"],
      section: signOff,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the client signs",
      section: signOff,
    },
  ],
})
