import type { NextRequest } from "next/server"

import { requireSession } from "@/lib/session"
import { ensureToolsRegistered } from "@/lib/tools"
import { getDatabase } from "@/server/database"
import { sendRecordFile } from "@imhogen/engine/files/send-record-file"

// Sends a person to a client file stored on a record they may read.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ recordId: string }> }
) {
  const { recordId } = await params

  // The link is found through the record's tool definition, so the tools must
  // be in the registry before the first lookup.
  ensureToolsRegistered()

  const session = await requireSession()

  return sendRecordFile({
    ctx: { database: getDatabase(), actor: session.user.id },
    input: { request, recordId },
  })
}
