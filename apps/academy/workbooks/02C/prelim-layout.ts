import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CONSTR_REQS, MATH_GROUPS, PRELIM_LAYOUT } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { DIMENSIONS, LEAST, LOCKED, OPEN } from "./lists"

// P5a.5: the machine's overall size, the spatial zones where each constructional group
// sits, and a layout drawing. Setting a zone to Locked locks nothing in the app: it
// says that the team is done with it.
export const prelimLayout = defineTool({
  id: PRELIM_LAYOUT,
  name: "Prelim Layout",
  workbook: "02C",
  tier: "both",
  fields: [
    {
      key: "overallSize",
      label: "Overall machine size",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: DIMENSIONS.map(({ dimension }) => ({ dimension })),
      columns: [
        { key: "dimension", label: "Dimension", type: "text" },
        {
          key: "allowed",
          label: "Largest Allowed (mm)",
          type: "number",
          required: true,
        },
        {
          key: "setBy",
          label: "Set By",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: CONSTR_REQS,
              field: "requirements",
              column: "id",
              describedBy: "statement",
            },
          ],
          required: true,
        },
        {
          key: "machine",
          label: "Machine (mm)",
          type: "number",
          required: true,
        },
        {
          key: "roomLeft",
          label: "Room Left (mm)",
          type: "text",
          systemFilled: true,
          wraps: true,
          warns: { endsWith: " over" },
        },
      ],
    },
    {
      key: "zones",
      label: "Zones",
      type: "table",
      required: true,
      startsWithRow: LEAST.zones,
      leastRows: LEAST.zones,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "Zone ID",
          type: "text",
          numbered: { prefix: "ZON-", digits: 2, keptIn: "lastZone" },
        },
        {
          key: "name",
          label: "Spatial Zone",
          type: "text",
          required: true,
        },
        {
          key: "groups",
          label: "Assigned Constructional Groups",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: MATH_GROUPS,
              field: "groups",
              column: "id",
              describedBy: "name",
            },
          ],
          showUnpicked: "Groups not in any zone",
          required: true,
        },
        {
          key: "length",
          label: "Length (mm)",
          type: "number",
          required: true,
        },
        {
          key: "width",
          label: "Width (mm)",
          type: "number",
          required: true,
        },
        {
          key: "height",
          label: "Height (mm)",
          type: "number",
          required: true,
        },
        {
          key: "datum",
          label: "Primary Datum",
          type: "text",
          required: true,
        },
        {
          key: "clearance",
          label: "Clearance Target",
          type: "text",
          required: true,
        },
        {
          key: "mass",
          label: "Est. Mass (kg)",
          type: "number",
          required: true,
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: [LOCKED, OPEN],
          startsAs: OPEN,
          required: true,
        },
      ],
    },
    lastNumber("lastZone"),
    totalInWords("zonesLocked", "Zones locked"),
    totalInWords("estimatedDryMass", "Estimated dry mass"),
    totalInWords("maximumDryMass", "Maximum dry mass"),
    {
      ...totalInWords("massLeft", "Mass left"),
      warns: { endsWith: " over" },
    },
    {
      key: "layoutSketch",
      label: "Preliminary dimensional layout",
      type: "drawing",
      required: true,
    },
  ],
})
