// D6.8, Revised Technical Data Package: once a round's D6.7 locks, the AE
// compiles the revised package as a new version, uploads each file,
// confirms the old files are archived and signs, which locks D6.8.
export const REVISED_TDP = "D6.8"

// The Native CAD Assembly stays IMHOGEN's own: the client never sees its row.
export const NATIVE_CAD_ASSEMBLY = "Native CAD Assembly (Internal Only)"

// The sheet's four starting rows of 2.0, which stay on every revised package.
export const revisedFiles = [
  "General Arrangement Drawing (Updated)",
  "Final Bill of Materials",
  "Revised 3D Renders",
  NATIVE_CAD_ASSEMBLY,
]

// The package D6.1 sends the client in round 1.
export const FIRST_PACKAGE = "v1.0"

// The version a round's revised package starts as: v2.0 in round 1, v3.0 in
// round 2, and so on.
export function packageVersionFor(cycle: number): string {
  return `v${Math.max(1, Math.trunc(cycle)) + 1}.0`
}
