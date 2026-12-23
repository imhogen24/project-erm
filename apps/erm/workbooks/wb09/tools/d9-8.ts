import {
  DELIVERY_AUTHORIZATION,
  YES,
  yesNo,
} from "@/lib/delivery-authorization"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Dispatch metadata"

const clearance = "2.0 Clearance verification"

const logistics = "3.0 Logistics directive"

const closure = "4.0 Phase closure"

// D9.8, Delivery Authorization Notice, Workbook 9 on both tiers, its last
// tool, open once D9.7 locks. The QA Officer confirms the certificate is on
// the machine and the machine is crated, sets the delivery day and site,
// closes Phase 9 and submits. The PM signs, which locks it and opens
// Workbooks 10 and 11 together.
export const d98 = defineTool({
  id: DELIVERY_AUTHORIZATION,
  name: "Delivery Authorization Notice",
  workbook: "wb09",
  tier: "both",
  signInTurn: { order: ["pmSignature"], approves: "pmSignature" },
  submitWhen: [
    {
      field: "certificateAttached",
      is: YES,
      message: "Attach the D9.7 certificate to the machine first",
    },
    {
      field: "crated",
      is: YES,
      message: "Crate the machine for transport first",
    },
    {
      field: "phaseClosed",
      is: YES,
      message: "Answer Yes once Phase 9 is closed",
    },
  ],
  announcesOnLock: {
    notifies: ["QA"],
    message: "Delivery is authorised",
  },
  fields: [
    {
      key: "issuedBy",
      label: "Issuing QA Officer",
      type: "select",
      options: [],
      optionsFromPeople: { from: "staff", roles: ["QA"] },
      required: true,
      section: metadata,
    },
    {
      key: "noticeDate",
      label: "Notice Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "projectName",
      label: "Project Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "receivingPm",
      label: "Receiving PM",
      type: "select",
      options: [],
      // Only the project's PM signs it out.
      optionsFromPeople: { from: "project", roles: ["PM"] },
      required: true,
      section: metadata,
    },
    {
      key: "certificateAttached",
      label:
        "Is the D9.7 Final QA Release Certificate physically attached to the machine?",
      type: "select",
      options: yesNo,
      required: true,
      section: clearance,
    },
    {
      key: "crated",
      label: "Is the machine securely palletized/crated for transport?",
      type: "select",
      options: yesNo,
      required: true,
      section: clearance,
    },
    {
      key: "targetDate",
      label: "Target Delivery / Handover Date",
      type: "date",
      required: true,
      section: logistics,
    },
    {
      key: "location",
      label: "Delivery Location / Client Site",
      type: "longText",
      required: true,
      section: logistics,
    },
    {
      key: "transport",
      label: "Special Transport Requirements",
      type: "longText",
      section: logistics,
    },
    {
      key: "phaseClosed",
      label:
        "Is Phase 9 (Testing) officially closed, and is the project moving to Phase 10 (Client Handover)?",
      type: "select",
      options: yesNo,
      required: true,
      section: closure,
    },
    {
      key: "pmSignature",
      label: "Project Manager Signature",
      type: "signature",
      signedBy: ["PM"],
      section: closure,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the PM signs",
      section: closure,
    },
  ],
})
