import { fileNameOf, type MadeFile } from "@imhogen/engine/files/file-response"
import writeXlsxFile, {
  type CellObject,
  type Sheet,
} from "write-excel-file/universal-single-thread"
import { z } from "zod"

import { screenDataOf } from "./screen-data"
import { screenSheets } from "./screen-sheets"
import type { CellKind, SheetCell, XlsxSheet } from "./xlsx-cells"

// The Excel file of a screen. It is only written: Academy reads no Excel file.

// Soft apricot is what people fill in and soft green what is worked out, as in Daniel's
// workbooks.
const fills: Partial<Record<CellKind, string>> = {
  typed: "#FCE5CD",
  worked: "#D9EAD3",
  head: "#EFEFEF",
}

const LINE = "#D9D9D9"

const NARROWEST = 10

const WIDEST = 60

const textIn = z.string()

const numberIn = z.number()

// How wide a cell reads, with room for a number or a date in its format.
const shownLength = ({ value }: SheetCell) =>
  Math.max(
    ...(textIn
      .safeParse(value)
      .data?.split("\n")
      .map(({ length }) => length) ?? [14])
  )

const widthsOf = (rows: readonly SheetCell[][]) =>
  Array.from(
    { length: Math.max(...rows.map((row) => row.length)) },
    (_, at) => ({
      width: Math.min(
        WIDEST,
        Math.max(
          NARROWEST,
          // The filter's button stands beside the name of a column.
          ...rows.map((row) => (row[at] ? shownLength(row[at]) + 4 : 0))
        )
      ),
    })
  )

function cellObject({ kind, value, format }: SheetCell): CellObject {
  const look = {
    alignVertical: "top",
    borderColor: LINE,
    borderStyle: "thin",
    ...(fills[kind] && { backgroundColor: fills[kind] }),
    ...(kind === "head" && { fontWeight: "bold" as const }),
    ...(format !== undefined && { format }),
  } as const

  // The type is always named, so a text is never taken for anything else, and `formula`
  // is never given.
  const number = numberIn.safeParse(value).data

  if (number !== undefined) {
    return { ...look, type: Number, value: number }
  }

  if (value instanceof Date) {
    return { ...look, type: Date, value, align: "left" }
  }

  const text = textIn.safeParse(value).data

  return text === undefined
    ? look
    : { ...look, type: String, value: text, wrap: kind !== "head" }
}

const sheetOf = ({ name, rows, filtered }: XlsxSheet): Sheet<never> => ({
  sheet: name,
  data: rows.map((row) => row.map(cellObject)),
  columns: widthsOf(rows),
  ...(filtered !== undefined && {
    stickyRowsCount: 1,
    autoFilter: {
      from: { row: 1, column: 1 },
      to: { row: filtered, column: rows[0]!.length },
    },
  }),
})

export const xlsxOf = async (sheets: readonly XlsxSheet[]): Promise<Buffer> =>
  Buffer.from(await writeXlsxFile(sheets.map(sheetOf)).toArrayBuffer())

// Made from the same data as Export data, through the same checks.
export async function screenXlsxFile(
  asked: Parameters<typeof screenDataOf>[0]
): Promise<MadeFile> {
  const { name, data, tool, values } = await screenDataOf(asked)

  return {
    fileName: fileNameOf("xlsx", ...name),
    content: await xlsxOf(screenSheets(data, { tool, values })),
  }
}
