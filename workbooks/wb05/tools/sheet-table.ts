// A read-only table shown exactly as the sheet writes it, such as the CATK
// tools' guides and control checkpoints. `beside` draws it next to the table
// before it on a wide screen.
export function sheetTable(
  key: string,
  label: string,
  columns: [string, string][],
  rows: string[][],
  beside = false
) {
  return {
    key,
    label,
    type: "table",
    readOnly: true,
    ...(beside && { beside }),
    fixedRows: rows.map((row) =>
      Object.fromEntries(
        columns.map(([column], index) => [column, row[index]!])
      )
    ),
    columns: columns.map(([column, columnLabel]) => ({
      key: column,
      label: columnLabel,
      type: "text" as const,
    })),
  } as const
}
