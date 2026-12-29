import type { JsonValue } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { importMessages, MAX_IMPORT_BYTES } from "@/lib/import-data"
import { SCHEMA_VERSION, screenData, type ScreenData } from "@/lib/screen-data"

type Screen = { requestId: string; tool: { id: string; name: string } }

type Read =
  | { data: ScreenData; problem?: undefined }
  | { data?: undefined; problem: string }

// Made once: it is asked of every value in a file.
const someText = z.string()

const numbered = z.object({ schema_version: z.number() })

function parsed(content: string): JsonValue | undefined {
  try {
    // A file saved on Windows may start with a mark that is no part of the JSON.
    return z.json().safeParse(JSON.parse(content.replace(/^\uFEFF/, ""))).data
  } catch {
    // Not JSON, or nested too deeply to be read.
    return undefined
  }
}

const isStorable = (text: string) => text.isWellFormed() && !text.includes("\0")

// Whether the database can hold every text of it. No answer saved in Academy has one it
// cannot, so such a file is none of ours.
function mayBeStored(value: JsonValue): boolean {
  const text = someText.safeParse(value)

  if (text.success) {
    return isStorable(text.data)
  }

  return value instanceof Object
    ? Object.entries(value).every(
        ([key, each]) => isStorable(key) && mayBeStored(each)
      )
    : true
}

// The data file in `content` when it is one of this screen, or why not, in the words
// people read. The first check that fails gives them.
export function readImportFile(
  content: string,
  { requestId, tool }: Screen
): Read {
  if (Buffer.byteLength(content, "utf8") > MAX_IMPORT_BYTES) {
    return { problem: importMessages.tooLarge }
  }

  const json = parsed(content)

  if (json === undefined) {
    return { problem: importMessages.notOurs }
  }

  // Read by itself, as the whole format takes only today's number.
  const version = numbered.safeParse(json).data?.schema_version

  if (version !== undefined && version !== SCHEMA_VERSION) {
    return { problem: importMessages.otherFormat }
  }

  const { data } = screenData.safeParse(json)

  if (!data || !mayBeStored(json)) {
    return { problem: importMessages.notOurs }
  }

  if (data.project.id !== requestId) {
    return {
      problem: `This file is from another project: ${data.project.id}.`,
    }
  }

  if (data.tool_id !== tool.id) {
    return { problem: `This file is from another screen: ${data.tool_name}.` }
  }

  return { data }
}
