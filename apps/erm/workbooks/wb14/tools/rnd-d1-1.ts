import {
  RENDERING_EXECUTION,
  renderingStages,
} from "@/server/rendering/rendering-execution"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const configuration = "1.0 Render configuration & hardware metadata"

// RND.D1.1, KeyShot 3D Rendering Execution Engine, Workbook 14 Tier 1. It
// opens once D6.5.2 locks. The Assigned Engineer, the sheet's Rendering
// Executor, sets the render's size, engine and samples (starting as the
// sheet does, server/rendering/rendering-execution.ts), then tracks each
// component through the five KeyShot stages. Every row's Est. Compute Load
// is worked out from the configuration. The table opens on ten empty rows;
// those left blank are passed by and dropped on submit. The AE submits once
// every row's stages are Done and its render is ready or complete, which
// locks it.
export const rndD11 = defineTool({
  id: RENDERING_EXECUTION,
  name: "KeyShot 3D Rendering Execution Engine",
  workbook: "wb14",
  tier: 1,
  locksOnSubmit: true,
  submitWhen: [
    ...renderingStages.map(([key, label]) => ({
      field: "components",
      column: key,
      is: "Done",
      namesRows: true as const,
      message: `${label} must be Done in every row`,
    })),
    {
      field: "components",
      noRow: { renderStatus: "In Progress" },
      namedBy: ["componentName"],
      message: "Render Status must be Ready for Render or Complete",
    },
  ],
  fields: [
    {
      key: "baseWidth",
      label: "Base Resolution Width(px)",
      type: "number",
      required: true,
      section: configuration,
    },
    {
      key: "baseHeight",
      label: "Base Resolution Height(px)",
      type: "number",
      required: true,
      section: configuration,
    },
    {
      key: "coreEngine",
      label: "Target Core Engine",
      type: "select",
      required: true,
      options: ["GPU / CUDA", "CPU"],
      section: configuration,
    },
    {
      key: "targetSamples",
      label: "Baseline Target Samples",
      type: "number",
      required: true,
      section: configuration,
    },
    {
      key: "components",
      label: "Rendering execution matrix",
      type: "table",
      required: true,
      startsWithRow: 10,
      blankRowsIgnored: true,
      blankRowsDropped: true,
      confirmRemove: true,
      rowName: { column: "pid", fallback: "PID" },
      section: "2.0 Rendering execution matrix",
      columns: [
        { key: "pid", label: "PID", type: "text", numbered: true },
        {
          key: "componentName",
          label: "Component / Assembly Name",
          type: "text",
          required: true,
        },
        {
          key: "assignee",
          label: "Assignee",
          type: "select",
          required: true,
          options: [],
          optionsFromPeople: { from: "project" },
        },
        {
          key: "priority",
          label: "Priority",
          type: "select",
          required: true,
          options: ["High", "Med", "Low"],
        },
        ...renderingStages.map(([key, label]) => ({
          key,
          label,
          type: "select" as const,
          required: true,
          options: ["Pending", "WIP", "Done"],
          startsAs: "Pending",
        })),
        {
          key: "renderStatus",
          label: "Render Status",
          type: "select",
          required: true,
          options: ["In Progress", "Ready for Render", "Complete"],
        },
        {
          key: "computeLoad",
          label: "Est. Compute Load",
          type: "text",
          systemFilled: true,
          computed: {
            loadOf: ["baseWidth", "baseHeight", "targetSamples"],
            over: [
              { value: 2_000_000_000, says: "Critical load" },
              { value: 1_000_000_000, says: "High load" },
            ],
            otherwise: "Standard load",
          },
        },
      ],
    },
  ],
})
