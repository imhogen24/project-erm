import {
  draftingPhases,
  EDDMS_HUB,
  elementTypes,
  titleBlock,
} from "@/lib/eddms-hub"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Project metadata & deadlines"

// A value the app fills from the project, never typed.
function system(key: string, label: string) {
  return {
    key,
    label,
    type: "text",
    systemFilled: true,
    section: metadata,
  } as const
}

// Key D's selects of the codes typed in Key A and Key B, as they are typed.
function codesOf(field: string, column: string) {
  return { from: "column", field, column } as const
}

// The EDDMS project hub, the first tool of Workbook 6, on Tier 1 only,
// opened once P6.2 locks. The PM records the project's details for the CAD
// files (the pink ones from the project, server/drafting/eddms-hub.ts), a
// deadline for each of the seven drafting phases, the title block every
// drawing carries, and the codes Key D builds every CAD file name from.
// Nobody approves it: the PM's submit locks it.
export const d651 = defineTool({
  id: EDDMS_HUB,
  name: "EDDMS Project Hub & Title",
  workbook: "wb06",
  tier: 1,
  locksOnSubmit: true,
  fields: [
    system("title", "Title"),
    {
      key: "subject",
      label: "Subject",
      type: "text",
      section: metadata,
    },
    {
      key: "author",
      label: "Author",
      type: "select",
      options: [],
      optionsFromPeople: { from: "project" },
      section: metadata,
    },
    system("manager", "Manager"),
    {
      key: "company",
      label: "Company",
      type: "text",
      systemFilled: true,
      fixedValue: "IMHO GEN",
      section: metadata,
    },
    system("category", "Category"),
    {
      key: "keywords",
      label: "Keywords",
      type: "text",
      section: metadata,
    },
    system("project", "Project"),
    system("partNumber", "Part Number"),
    {
      key: "description",
      label: "Description",
      type: "longText",
      section: metadata,
    },
    {
      key: "costCenter",
      label: "Cost Center",
      type: "text",
      systemFilled: true,
      fixedValue: "R&D and BI",
      section: metadata,
    },
    system("designer", "Designer"),
    {
      key: "engineer",
      label: "Engineer",
      type: "select",
      options: [],
      optionsFromPeople: { from: "project", roles: ["LE", "AE"] },
      section: metadata,
    },
    system("creationDate", "Creation Date"),
    {
      key: "projectCode",
      label: "Project Code",
      type: "text",
      required: true,
      placeholder: "Such as MSL",
      section: metadata,
    },
    ...draftingPhases.map(
      (phase) =>
        ({
          key: phase.key,
          label: `${phase.name} Deadline`,
          type: "date",
          required: true,
          section: metadata,
        }) as const
    ),
    {
      key: "titleBlock",
      label: "2.0 Global title block variables (standardized for all sheets)",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: titleBlock.map((row): Record<string, string> =>
        row.fixed
          ? { variable: row.variable, value: row.value }
          : { variable: row.variable }
      ),
      columns: [
        { key: "variable", label: "Variable Name", type: "text" },
        {
          key: "value",
          label: "Value to be entered on CAD Sheets",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "keyA",
      label: "Key A: System / model variant identifier",
      type: "table",
      required: true,
      startsWithRow: true,
      rowName: { column: "code", fallback: "Row" },
      confirmRemove: true,
      columns: [
        { key: "code", label: "Code", type: "text", required: true },
        { key: "meaning", label: "Meaning / Target Package", type: "text" },
        {
          key: "reference",
          label: "Operational Assignment Reference",
          type: "text",
        },
      ],
    },
    {
      key: "keyB",
      label: "Key B: Subsystem classification (hierarchical hundreds)",
      type: "table",
      required: true,
      startsWithRow: true,
      rowName: { column: "code", fallback: "Row" },
      confirmRemove: true,
      columns: [
        { key: "code", label: "Code Block", type: "text", required: true },
        { key: "domain", label: "Subsystem Domain", type: "text" },
        {
          key: "examples",
          label: "Examples of Components Included",
          type: "text",
        },
      ],
    },
    {
      key: "keyC",
      label: "Key C: Element type codes",
      type: "table",
      required: true,
      rowName: { column: "prefix", fallback: "Row" },
      confirmRemove: true,
      fixedRows: elementTypes.map(({ prefix, asset }) => ({ prefix, asset })),
      columns: [
        { key: "prefix", label: "Prefix", type: "text", required: true },
        { key: "asset", label: "Type of Asset", type: "text", required: true },
        {
          key: "template",
          label: "Target Inventor Template",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "keyD",
      label: "Key D: File names",
      type: "table",
      required: true,
      startsWithRow: true,
      rowName: { column: "row", fallback: "Row" },
      confirmRemove: true,
      columns: [
        { key: "row", label: "Row", type: "text", numbered: true },
        {
          key: "projectCode",
          label: "Project Short Code",
          type: "text",
          systemFilled: true,
          computed: { joined: [{ field: "projectCode" }] },
        },
        {
          key: "variant",
          label: "Variant Identifier",
          type: "select",
          required: true,
          options: [],
          optionsFromPeople: codesOf("keyA", "code"),
        },
        {
          key: "subsystem",
          label: "Subsystem Classification",
          type: "select",
          required: true,
          options: [],
          optionsFromPeople: codesOf("keyB", "code"),
        },
        {
          key: "element",
          label: "Element Type & Seq. Num",
          type: "text",
          required: true,
          placeholders: ["Such as A00"],
        },
        {
          key: "name",
          label: "Descriptive Name",
          type: "text",
          required: true,
        },
        {
          key: "fileName",
          label: "Automated Output Filename",
          type: "text",
          systemFilled: true,
          copyable: true,
          computed: {
            joined: [
              { field: "projectCode" },
              { text: "-" },
              { column: "variant" },
              { text: "-" },
              { column: "subsystem" },
              { text: "-" },
              { column: "element" },
              { text: " " },
              { column: "name" },
            ],
          },
        },
        {
          key: "modeler",
          label: "Modeler",
          type: "select",
          options: [],
          optionsFromPeople: { from: "project" },
          showsInitials: true,
        },
      ],
    },
  ],
})
