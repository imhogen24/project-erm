"use client"

import type { FormValues } from "@imhogen/engine/fields/values"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { RecordForm } from "@imhogen/ui/components/record-form"
import { AcademyRecordApp } from "@/components/tools/record-app"
import type { Around } from "@/lib/live-values"

// A client never saves anything; no server action is exposed to the browser.
const noopSave: Parameters<typeof RecordForm>[0]["save"] = async () => ({
  status: "error",
  message: "",
})

// One approved screen as a client reads it: plain read-only sheet with live
// sums from approved answers and file addresses under `/api/shared/`.
export function SharedRecordScreen({
  projectId,
  tool,
  values,
  around,
  fileBase,
}: {
  projectId: string
  tool: ToolDefinition
  values: FormValues
  around: Around
  fileBase: string
}) {
  return (
    <AcademyRecordApp isKept around={around} fileBase={fileBase}>
      <RecordForm
        tool={tool}
        projectId={projectId}
        cycle={1}
        values={values}
        // Uses the tool ID as the file route key so no database record ID
        // reaches the browser.
        recordId={tool.id}
        canWrite={false}
        canApprove={false}
        signable={[]}
        save={noopSave}
      />
    </AcademyRecordApp>
  )
}
