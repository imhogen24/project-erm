import type { ServiceTrack } from "@/db/schema"
import type { PreviewSource } from "@imhogen/engine/tools/define-tool"
import { tools } from "@imhogen/engine/tools/registry"
import { catalogOf } from "@imhogen/engine/workflow/tracks"

// The tool a preview of `id` shows on a project of this track: the tool
// itself, or the variant that takes its place there, such as T3.D1.15a for
// D1.15 on Tier 3. Undefined when the track skips the tool.
export function shownTool(id: string, track: ServiceTrack) {
  return catalogOf(tools.listTools()).onTrack(id, track)
}

// The tool a preview of another tool shows on the track: its `tier3` on
// Tier 3 when it names one, else the tool the track shows for it.
export function shownSource(
  source: { tool: string; tier3?: string },
  track: ServiceTrack
) {
  return track === "Tier_3" && source.tier3
    ? shownTool(source.tier3, track)
    : shownTool(source.tool, track)
}

// What a PDF preview points to, by the name people know it by, such as
// "D1.15 Project Brief & Draft Budget" or "Company SLA". Given the project's
// track, a tool is named as the tool that track shows.
export function sourceName(source: PreviewSource, track?: ServiceTrack) {
  if ("file" in source) {
    return source.title
  }

  if ("approvedInvoice" in source) {
    return "Approved invoice"
  }

  // An upload is named by its tool and its field, without the sheet's
  // "Link to", such as "D2.12 Executed PDF".
  if ("upload" in source) {
    const id =
      (track && shownTool(source.upload.tool, track)) ?? source.upload.tool

    const label = tools
      .getTool(id)
      ?.fields.find((field) => field.key === source.upload.field)
      ?.label.replace(/^Link to /, "")

    return `${id} ${label ?? source.upload.field}`
  }

  const id = (track && shownSource(source, track)) ?? source.tool
  const tool = tools.getTool(id)

  // One run of an inspection is named by its run, such as "D9.3 · Run 2".
  if (tool?.manyRecords?.runs && "cycle" in source && source.cycle) {
    return `${tool.id} · Run ${source.cycle}`
  }

  return tool ? `${tool.id} ${tool.name}` : id
}
