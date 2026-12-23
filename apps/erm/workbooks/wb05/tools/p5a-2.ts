import { defineTool } from "@imhogen/engine/tools/define-tool"

import { priorityOptions, propertyClassOptions } from "./p1-4"

const references = "Reference documents"

// P5a.2, Detailed Constructional Requirements, Workbook 5 Tier 1. It opens
// once P5a.1 locks. The Lead Engineer takes each constructional
// requirement from P5a.1 and adds the detail needed to design and check
// it: category, class, tolerance, priority and analysis method. The table
// starts with P5a.1's rows (Group/Part and Requirement copied in,
// editable) and the LE can add or remove rows. The HE writes Review Notes
// and approves it, which locks it, or sends it back.
export const p5a2 = defineTool({
  id: "P5a.2",
  name: "Detailed Constructional Requirements",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewNotes"],
  fields: [
    {
      key: "p11DesignBrief",
      label: "P1.1 Design Brief",
      type: "pdfPreview",
      source: { tool: "P1.1" },
      section: references,
    },
    {
      key: "p12LifePhaseAnalysis",
      label: "P1.2 Life Phase Analysis",
      type: "pdfPreview",
      source: { tool: "P1.2" },
      section: references,
    },
    {
      key: "p13LifePhaseRequirements",
      label: "P1.3 Life Phase Requirements",
      type: "pdfPreview",
      source: { tool: "P1.3" },
      section: references,
    },
    {
      key: "p14SystemBasedRequirements",
      label: "P1.4 System-Based Requirements",
      type: "pdfPreview",
      source: { tool: "P1.4" },
      section: references,
    },
    {
      key: "p15EnvironmentalRegulatoryRequirements",
      label: "P1.5 Environmental & Regulatory Requirements",
      type: "pdfPreview",
      source: { tool: "P1.5" },
      section: references,
    },
    {
      key: "p16MasterDesignSpecification",
      label: "P1.6 Master Design Specification",
      type: "pdfPreview",
      source: { tool: "P1.6" },
      section: references,
    },
    {
      key: "requirements",
      label: "Detailed requirements",
      type: "table",
      required: true,
      startsWithRow: true,
      section:
        "P5.1.2 — Establish and analyze the requirements for the constructional structure and constructional parts",
      columns: [
        { key: "rqn", label: "RQN", type: "text", numbered: true },
        {
          key: "constructionalGroup",
          label: "Constructional Group/Part",
          type: "text",
          required: true,
        },
        {
          key: "requirement",
          label: "Requirement",
          type: "longText",
          required: true,
        },
        {
          key: "category",
          label: "Category",
          type: "select",
          required: true,
          options: [
            "Functional",
            "Performance",
            "Safety",
            "Ergonomic",
            "Maintenance",
            "Structural",
            "Constraint",
          ],
        },
        {
          key: "class",
          label: "Class",
          type: "select",
          required: true,
          options: [...propertyClassOptions, "Maintainability"],
        },
        {
          key: "tolerances",
          label: "Tolerances",
          type: "text",
          required: true,
        },
        {
          key: "priority",
          label: "Priority",
          type: "select",
          required: true,
          options: [...priorityOptions],
        },
        {
          key: "analysisMethod",
          label: "Analysis method",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "reviewNotes",
      label: "Review Notes",
      type: "longText",
    },
  ],
})
