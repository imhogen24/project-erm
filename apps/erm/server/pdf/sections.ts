import type { ServiceTrack } from "@/db/schema"
import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  sectionsOf as sectionsIn,
  type PreviewNames,
  type Section,
} from "@imhogen/engine/pdf/record-document"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import type { Fills } from "@imhogen/engine/tools/placeholders"

import { shownSource, sourceName } from "./preview-source"

// What the PDF calls the tools its previews point to: given the project's track,
// as that track shows them.
const previewNames = (track?: ServiceTrack): PreviewNames => ({
  nameOf: (source) => sourceName(source, track),
  has: (tool) => !track || shownSource({ tool }, track) !== undefined,
})

// The engine's `sectionsOf`, with the ERM's names for its PDF previews.
export function sectionsOf(
  tool: ToolDefinition,
  values: JsonObject,
  names?: ReadonlyMap<string, string>,
  track?: ServiceTrack,
  fills?: Fills
): Section[] {
  return sectionsIn(tool, values, names, previewNames(track), fills)
}
