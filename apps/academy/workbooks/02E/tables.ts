import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { FEA_RESULTS, MASTER_BOM } from "@/lib/tool-id"
import { hotspotsTable } from "@/workbooks/02D/tables"

import { assyLevels, LEAST, makeBuyOptions, NO, TOP_PARENT, YES } from "./lists"

// The tables of 02E as pure data (no defineTool call), so lib/parts-list.ts and
// lib/assembly-tree.ts can read them without loading the app definition.

const yesOrNo = (key: string, label: string): Column => ({
  key,
  label,
  type: "select",
  options: [YES, NO],
  startsAs: NO,
  required: true,
})

export const partsTable: TableField = {
  key: "parts",
  label: "Parts",
  type: "table",
  required: true,
  startsWithRow: LEAST.parts,
  leastRows: LEAST.parts,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Part" },
  columns: [
    {
      key: "id",
      label: "Item",
      type: "text",
      numbered: { prefix: "BOM-", digits: 2, keptIn: "lastPart" },
    },
    {
      key: "partNumber",
      label: "Part No.",
      type: "text",
      required: true,
      unique: true,
    },
    {
      key: "name",
      label: "Part / Component Name",
      type: "text",
      required: true,
    },
    {
      key: "subAssembly",
      label: "Sub-Assembly",
      type: "text",
      required: true,
    },
    {
      key: "level",
      label: "Assy Lvl",
      type: "select",
      options: [...assyLevels],
      startsAs: "L2",
      required: true,
    },
    {
      key: "quantity",
      label: "Qty",
      type: "number",
      required: true,
    },
    {
      key: "makeBuy",
      label: "Make/Buy",
      type: "select",
      options: [...makeBuyOptions],
      required: true,
    },
    {
      key: "material",
      label: "Material Grade",
      type: "text",
      required: true,
    },
    {
      key: "unitMass",
      label: "Unit Mass (kg)",
      type: "number",
      required: true,
    },
    {
      key: "totalMass",
      label: "Total Mass (kg)",
      type: "text",
      systemFilled: true,
      wraps: true,
      isShort: true,
    },
    {
      key: "unitCost",
      label: "Unit Cost (GHS)",
      type: "number",
      required: true,
    },
    {
      key: "totalCost",
      label: "Total Cost (GHS)",
      type: "currency",
      systemFilled: true,
    },
    {
      key: "document",
      label: "Quote or Data Sheet",
      type: "fileLink",
      accept: "application/pdf,image/*",
    },
  ],
}

export const changesTable: TableField = {
  key: "changes",
  label: "Simulation changes in the parts list",
  type: "table",
  required: false,
  confirmRemove: true,
  rowName: { column: "hotspot", fallback: "Change" },
  columns: [
    {
      key: "hotspot",
      label: "Hotspot",
      type: "select",
      options: [],
      optionsFrom: [
        {
          tool: FEA_RESULTS,
          field: hotspotsTable.key,
          column: "id",
          describedBy: "hotspot",
        },
      ],
      storesId: true,
      unique: true,
      showUnpicked: "Hotspots not in this table",
      required: true,
    },
    {
      key: "modification",
      label: "CAD Modification",
      type: "text",
      systemFilled: true,
      wraps: true,
    },
    {
      key: "partsChanged",
      label: "Parts Changed",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        { field: partsTable.key, column: "id", describedBy: "name" },
      ],
    },
    yesOrNo("inPartsList", "In the Parts List?"),
  ],
}

export const nodesTable: TableField = {
  key: "nodes",
  label: "Product structure tree",
  type: "table",
  required: true,
  startsWithRow: LEAST.nodes,
  leastRows: LEAST.nodes,
  confirmRemove: true,
  movableRows: true,
  rowName: { column: "id", fallback: "Node" },
  columns: [
    {
      key: "id",
      label: "Node ID",
      type: "text",
      numbered: { prefix: "ND-", digits: 2, keptIn: "lastNode" },
    },
    {
      key: "parent",
      label: "Parent Node",
      type: "select",
      options: [TOP_PARENT],
      optionsFromKeptRows: { describedBy: "description" },
      required: true,
    },
    {
      key: "level",
      label: "Level",
      type: "text",
      systemFilled: true,
      wraps: true,
      isShort: true,
    },
    {
      key: "partNumber",
      label: "Part / Assy No.",
      type: "text",
      required: true,
      unique: true,
    },
    {
      key: "description",
      label: "Description",
      type: "text",
      required: true,
    },
    {
      key: "parts",
      label: "Parts",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: MASTER_BOM,
          field: partsTable.key,
          column: "id",
          describedBy: "name",
        },
      ],
      showUnpicked: "Parts in no node",
    },
    {
      key: "quantity",
      label: "Qty",
      type: "number",
      required: true,
    },
    yesOrNo("synced", "3D and BOM Match?"),
    yesOrNo("locked", "Tree Locked?"),
  ],
}
