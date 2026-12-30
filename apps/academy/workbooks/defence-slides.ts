import {
  defineTool,
  type ToolDefinition,
} from "@imhogen/engine/tools/define-tool"

import { PARTS_COLUMN } from "@/lib/offered-work"
import { MOST_SLIDES, slideMessages, SLIDES_TABLE } from "@/lib/slides"
import { SLIDES_NAME, toolIdOf } from "@/lib/tool-id"

// The slides for the defence, the same screen in the last phase of each route. No team has
// to use it (lib/optional-screens.ts). What is wrong with a slide is in lib/slides.ts.
export const slidesTool = (workbook: "02G" | "03H" | "04H"): ToolDefinition =>
  defineTool({
    id: toolIdOf(workbook, "SLIDES"),
    name: SLIDES_NAME,
    workbook,
    tier: "both",
    fields: [
      {
        key: SLIDES_TABLE,
        label: "Slides",
        type: "table",
        layout: "stacked",
        rowName: { column: "heading", fallback: "Slide" },
        startsWithRow: true,
        mostRows: MOST_SLIDES,
        mostRowsMessage: slideMessages.full,
        confirmRemove: true,
        movableRows: true,
        columns: [
          { key: "heading", label: "Heading", type: "text", required: true },
          { key: "points", label: "Points", type: "longText" },
          {
            key: PARTS_COLUMN,
            label: "From approved work",
            type: "select",
            options: [],
            optionsFromWork: "parts",
            multiple: true,
            showsNames: true,
            searchable: true,
            mostPicks: 1,
          },
          { key: "picture", label: "Picture", type: "drawing" },
          { key: "sources", label: "Sources", type: "text" },
          { key: "say", label: "What to say", type: "longText" },
        ],
      },
    ],
  })
