"use client"

import { useMemo } from "react"

import type { FormValues } from "@imhogen/engine/fields/values"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import type {
  CommentSource,
  ShownThread,
} from "@imhogen/ui/components/comment-threads"
import {
  RecordAppProvider,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { RecordComments } from "@imhogen/ui/components/record-comments"
import { RecordForm } from "@imhogen/ui/components/record-form"
import { RowComments } from "@imhogen/ui/components/row-comments"
import { demoFileAddress } from "@/lib/demo-files"
import { hasLiveValues, liveValues, type Around } from "@/lib/live-values"
import { DEMO_PROJECT_ID } from "@/lib/project-paths"
import { roleNames } from "@/lib/role-names"
import { typedProblems } from "@/lib/typed-problems"

// Nothing can be written in the demo: no server action is passed, and no
// control calls these.
const noopSave: Parameters<typeof RecordForm>[0]["save"] = async () => ({
  status: "error",
  message: "",
})

const noopComment: CommentSource["add"] = async () => ({
  status: "error",
  message: "",
})

const noopResolve: CommentSource["resolve"] = async () => ({
  status: "error",
  message: "",
})

// One screen of the public demo: live sums and public drawing addresses, read
// only, with its row comments and Comments box.
export function DemoRecordScreen({
  tool,
  recordId,
  values,
  around,
  threads,
  tables,
}: {
  tool: ToolDefinition
  recordId: string
  values: FormValues
  around: Around
  threads: ShownThread[]
  tables: string[]
}) {
  const app = useMemo(
    (): RecordApp => ({
      hasLiveValues,
      liveValues: (toolId, current) => liveValues(toolId, current, around),
      problems: (toolId, current, definition) =>
        typedProblems(toolId, current, definition, around),
      picksWithoutPdf: true,
      picksMayGo: true,
      keepsTables: true,
      fileAddress: demoFileAddress,
      upload: async () => [],
    }),
    [around]
  )

  const comments: CommentSource = {
    recordId,
    threads,
    add: noopComment,
    resolve: noopResolve,
    canWrite: false,
    roleTitles: roleNames,
  }

  return (
    <RowComments comments={comments} tables={tables}>
      <RecordAppProvider app={app}>
        <RecordForm
          tool={tool}
          projectId={DEMO_PROJECT_ID}
          cycle={1}
          values={values}
          recordId={recordId}
          canWrite={false}
          canApprove={false}
          signable={[]}
          save={noopSave}
        />
      </RecordAppProvider>
      <RecordComments {...comments} />
    </RowComments>
  )
}
