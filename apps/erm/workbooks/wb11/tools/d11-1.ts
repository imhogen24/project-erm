import {
  DISPATCH_WAYBILL,
  YES,
  custodyNote,
  transportCompanies,
  yesNo,
} from "@/lib/dispatch-waybill"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Dispatch metadata"

const transport = "2.0 Transport details"

const custody = "4.0 Transfer of custody"

// D11.1, Dispatch Schedule & Transport Waybill (Workbook 11, both tiers):
// the first tool of Workbook 11, open once D9.8 locks. The Logistics
// Officer, or the Inventory Officer who releases the goods, records when
// the machine leaves and where it goes, the transport and the cargo. Once
// it is complete and every item is loaded, the driver signs for the load
// on the officer's screen; any edit afterwards clears that signature. The
// officer then signs as dispatcher, which locks the waybill and tells the
// client and the PM the machine is on its way. Nobody approves it.
export const dispatchWaybill = defineTool({
  id: DISPATCH_WAYBILL,
  name: "Dispatch Schedule & Transport Waybill",
  workbook: "wb11",
  tier: "both",
  withoutSubmit: true,
  signInTurn: {
    order: ["driverSignature", "dispatcherSignature"],
    from: "driverName",
    checked: true,
  },
  submitWhen: [
    {
      field: "cargo",
      column: "loaded",
      is: YES,
      namesRows: true,
      message: "Every item must be loaded before the driver signs",
    },
  ],
  announcesOnLock: {
    notifies: ["Client", "PM"],
    message:
      "The machine is on its way, due [targetDate]. Driver: [driverName], [driverPhone]. Vehicle: [vehicleRegistration].",
  },
  fields: [
    {
      key: "dispatchOfficer",
      label: "Dispatch Officer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["LO"] },
      section: metadata,
    },
    {
      key: "dispatchDate",
      label: "Dispatch Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "dispatchTime",
      label: "Dispatch Time",
      type: "time",
      required: true,
      section: metadata,
    },
    {
      key: "projectClient",
      label: "Project Name / Client",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "targetDate",
      label: "Target Delivery Date",
      type: "date",
      required: true,
      notBefore: "dispatchDate",
      section: metadata,
    },
    {
      key: "deliveryAddress",
      label: "Delivery Address",
      type: "longText",
      required: true,
      section: metadata,
    },
    {
      key: "siteContact",
      label: "Client Site Contact",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "transportCompany",
      label: "Transport Company",
      type: "select",
      required: true,
      options: transportCompanies,
      section: transport,
    },
    {
      key: "driverName",
      label: "Driver Name",
      type: "text",
      required: true,
      section: transport,
    },
    {
      key: "driverPhone",
      label: "Driver Phone",
      type: "text",
      required: true,
      section: transport,
    },
    {
      key: "vehicleRegistration",
      label: "Vehicle Registration",
      type: "text",
      required: true,
      section: transport,
    },
    {
      key: "vehicleType",
      label: "Vehicle Type",
      type: "text",
      required: true,
      section: transport,
    },
    {
      key: "cargo",
      label: "3.0 Cargo manifest",
      type: "table",
      required: true,
      confirmRemove: true,
      rowName: { column: "sn", fallback: "Item" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "3" },
        {
          key: "item",
          label: "Item Description",
          type: "text",
          required: true,
        },
        {
          key: "quantity",
          label: "Quantity",
          type: "number",
          required: true,
          positive: true,
        },
        {
          key: "packaging",
          label: "Packaging / Protection Applied",
          type: "text",
          required: true,
        },
        {
          key: "loaded",
          label: "Verified Loaded?",
          type: "select",
          required: true,
          options: yesNo,
        },
      ],
    },
    {
      key: "custodyNote",
      label: custody,
      type: "instruction",
      content: custodyNote,
      section: custody,
    },
    {
      key: "driverSignature",
      label: "Driver Signature",
      type: "signature",
      signedBy: ["LO"],
      onSite: true,
      namedFrom: "driverName",
      section: custody,
    },
    {
      key: "driverSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the driver signs",
      section: custody,
    },
    {
      key: "dispatcherSignature",
      label: "IMHOGEN Dispatcher",
      type: "signature",
      signedBy: ["LO"],
      section: custody,
    },
    {
      key: "dispatchSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the dispatcher signs",
      section: custody,
    },
  ],
})
