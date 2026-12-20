// D10, Master Archival Database: the company-wide archive page, read by role
// from the permission matrix's "D10" row.
export const ARCHIVE_HUB = "D10"

// The workbook the archive follows, and the project page's anchor for it.
export const ARCHIVE_WORKBOOK = "wb10"

// The step a project shows once D10.6 has handed it over.
export const HANDED_OVER = "Handed over"

// What the archive page is searched by: its address's `q`, trimmed.
export function archiveQuery(
  searchParams: Record<string, string | string[] | undefined>
): string {
  const q = searchParams.q

  return (Array.isArray(q) ? q[0] : q)?.trim() ?? ""
}
