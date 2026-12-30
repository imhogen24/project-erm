// The parts of the page /design, in the order they stand.
export const designParts = [
  { id: "phase", label: "One phase" },
  { id: "rings", label: "Rings" },
  { id: "scale", label: "Scale" },
  { id: "colours", label: "Colours" },
  { id: "controls", label: "Controls" },
  { id: "rows", label: "Rows" },
  { id: "kept", label: "Open and pinned" },
  { id: "panels", label: "Panels" },
  { id: "messages", label: "Messages" },
] as const

export type DesignPart = (typeof designParts)[number]["id"]
