import { strFromU8, unzipSync } from "fflate"

// Reads an Excel file back, for tests alone: the app never opens one.

export type ReadCell = {
  value: string | number
  isText: boolean
  style: number
}

const unescaped = (text: string) =>
  text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&")

const columnOf = (address: string) =>
  [...address.replaceAll(/\d/g, "")].reduce(
    (sum, letter) => sum * 26 + letter.charCodeAt(0) - 64,
    0
  ) - 1

export function readXlsx(content: Buffer) {
  const parts = unzipSync(new Uint8Array(content))
  const text = (path: string) => strFromU8(parts[path]!)

  const shared = [
    ...text("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g),
  ].map(([, held]) =>
    unescaped(
      [...held!.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(([, t]) => t).join("")
    )
  )

  const names = [
    ...text("xl/workbook.xml").matchAll(/<sheet [^>]*?name="([^"]*)"/g),
  ].map(([, name]) => unescaped(name!))

  const sheets = names.map((name, index) => {
    const xml = text(`xl/worksheets/sheet${index + 1}.xml`)

    const rows = [...xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(
      ([, row]) => {
        const cells: (ReadCell | undefined)[] = []

        for (const [, attributes, held] of row!.matchAll(
          /<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
        )) {
          const address = /r="([A-Z]+\d+)"/.exec(attributes!)![1]!
          const isText = /t="s"/.test(attributes!)
          const raw = /<v>([\s\S]*?)<\/v>/.exec(held ?? "")?.[1]

          cells[columnOf(address)] =
            raw === undefined
              ? undefined
              : {
                  value: isText ? shared[Number(raw)]! : Number(raw),
                  isText,
                  style: Number(/s="(\d+)"/.exec(attributes!)?.[1] ?? -1),
                }
        }

        return cells
      }
    )

    return { name, xml, rows }
  })

  return { sheets, styles: text("xl/styles.xml") }
}
