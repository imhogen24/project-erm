import { sendRecordFile } from "@imhogen/engine/files/send-record-file"
import { notFound } from "next/navigation"
import type { NextRequest } from "next/server"

// The tools, through which a record's files are found.
import "@/lib/tools"
import { myContext } from "@/lib/projects"
import { olderCopiesOf } from "@/server/phases/kept-versions"
import { isReachable } from "@/server/phases/read-phases"

// Sends a person to a file stored on a record they may read, in a phase that has
// opened, also one that only an earlier version of the phase holds.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ recordId: string }> }
) {
  const { recordId } = await params
  const ctx = await myContext()

  if (!(await isReachable(ctx.database, recordId))) {
    notFound()
  }

  return sendRecordFile({
    ctx,
    input: { request, recordId },
    olderCopies: olderCopiesOf,
  })
}
