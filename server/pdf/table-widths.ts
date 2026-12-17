// How wide each column of a PDF table is, as a share of the table: enough
// for the longest word it holds, since words never break (record-pdf.tsx),
// and more for a column of long text, so a code such as "MSL-MS-100-A00"
// fits its cell while an empty column stays narrow. A picture column, such
// as D6.5.2a's, is sized for its thumbnail, not its file's name.

// A character's width, in ems of Helvetica, near enough to share space.
function charWidth(char: string) {
  if (/[A-Z0-9MW@%]/.test(char)) return 0.66

  if (/[-.,:;'|il()[\]/ ]/.test(char)) return 0.3

  return 0.52
}

function widthOf(text: string) {
  return [...text].reduce((total, char) => total + charWidth(char), 0)
}

// The least and most share a column gets, in ems, and a picture column's.
const least = 2.5

const most = 14

const pictureShare = 5

export function columnShares(
  header: string[],
  rows: string[][],
  pictureColumns: ReadonlySet<number> = new Set()
): number[] {
  return header.map((title, index) => {
    if (pictureColumns.has(index)) {
      return pictureShare
    }

    const cells = [title, ...rows.map((row) => row[index] ?? "")]

    const longestWord = Math.max(
      ...cells.flatMap((cell) => cell.split(/\s+/).map(widthOf))
    )

    const meanWidth =
      cells.reduce((total, cell) => total + widthOf(cell), 0) / cells.length

    // A share no wider than the most any one column takes, so one very long
    // word cannot squeeze a code beside it.
    return Math.min(most, Math.max(least, longestWord, meanWidth / 3))
  })
}
