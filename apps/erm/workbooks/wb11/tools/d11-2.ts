import {
  DAMAGED,
  INTACT,
  POST_TRANSIT_INSPECTION,
  YES,
  damageStatuses,
  inspectionPoints,
  yesNo,
} from "@/lib/post-transit-inspection"
import { DISPATCH_WAYBILL } from "@/lib/dispatch-waybill"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Arrival metadata"

const readiness = "3.0 Installation readiness"

// D11.2, Post-Transit Inspection Log (Workbook 11, both tiers): open once
// D11.1 locks. On arrival the Inventory Officer checks four points of the
// machine for transport damage. A Damaged point needs what is wrong and
// what will be done, tells the PM and the QA, and holds the record back
// until it is fixed and set to Intact again, its description kept. Once
// every point is Intact and the machine is whole and clear to move, the IO
// submits and the QA signs, which approves and locks it and tells the
// Field Engineer site acceptance (D11.3) is open.
export const postTransitInspection = defineTool({
  id: POST_TRANSIT_INSPECTION,
  name: "Post-Transit Inspection Log",
  workbook: "wb11",
  tier: "both",
  signInTurn: { order: ["qaSignature"], approves: "qaSignature" },
  submitWhen: [
    {
      field: "damage",
      column: "status",
      is: INTACT,
      namesRows: true,
      message: "Every point must be Intact",
    },
    {
      field: "allComponents",
      is: YES,
      message: "Answer Yes once every waybill item has arrived",
    },
    {
      field: "clearedToMove",
      is: YES,
      message: "Answer Yes once the unit can be moved into place",
    },
  ],
  announcesRowOnSave: {
    table: "damage",
    when: { column: "status", is: DAMAGED },
    needs: ["description", "action"],
    notifies: ["PM", "QA"],
    message:
      "[point] arrived damaged: [description]. Action required: [action]",
  },
  announcesOnLock: {
    notifies: ["LFE"],
    message:
      "The machine arrived on [arrivalDate] and is cleared for installation. Site acceptance (D11.3) is open.",
  },
  fields: [
    {
      key: "fieldEngineer",
      label: "Inspecting Field Engineer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["LFE"] },
      section: metadata,
    },
    {
      key: "arrivalDate",
      label: "Arrival Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "arrivalTime",
      label: "Arrival Time",
      type: "time",
      required: true,
      section: metadata,
    },
    {
      key: "projectClient",
      label: "Project / Client Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "waybill",
      label: "Waybill Reference",
      type: "pdfPreview",
      section: metadata,
      source: { tool: DISPATCH_WAYBILL },
    },
    {
      key: "damage",
      label: "2.0 Transit damage assessment",
      type: "table",
      required: true,
      fixedRows: inspectionPoints.map(() => ({})),
      onlyFixedRows: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "point",
          label: "Inspection Point",
          type: "text",
          required: true,
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: damageStatuses,
          tones: { [INTACT]: "good", [DAMAGED]: "bad" },
          required: true,
        },
        {
          key: "description",
          label: "Description of Damage (If any)",
          type: "text",
          requiredWhen: {
            column: "status",
            is: DAMAGED,
            message: "Say what is damaged",
          },
        },
        {
          key: "action",
          label: "Action Required",
          type: "text",
          requiredWhen: {
            column: "status",
            is: DAMAGED,
            message: "Say what will be done",
          },
        },
      ],
    },
    {
      key: "allComponents",
      label:
        "Did the equipment arrive with all components listed on the Waybill (D11.1)?",
      type: "select",
      required: true,
      options: yesNo,
      section: readiness,
    },
    {
      key: "clearedToMove",
      label:
        "Is the unit physically cleared to be moved to the final installation position?",
      type: "select",
      required: true,
      options: yesNo,
      section: readiness,
    },
    {
      key: "qaSignature",
      label: "Field Engineer Signature",
      type: "signature",
      signedBy: ["QA"],
      section: readiness,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the QA signs",
      section: readiness,
    },
  ],
})
