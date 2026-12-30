import type { FormValues } from "@imhogen/engine/fields/values"

import { ToolSheet } from "@imhogen/ui/components/tool-sheet"
import { LookToolHead } from "@/components/look/tool-head"
import { AppFrame } from "@/components/app-frame"
import { SharedRecordScreen } from "@/components/shared/shared-record-screen"
import { VersionNote } from "@/components/tools/version-note"
import { clientApprovedLine } from "@/lib/client-portal"
import {
  SHARED_PATH,
  sharedFilesBase,
  sharedPhasePath,
  sharedProjectPath,
  sharedScreenPdfPath,
} from "@/lib/project-paths"
import { myContext, orNotFound } from "@/lib/projects"
import { toolTitle } from "@/lib/tool-id"
// The tools, before one is looked up.
import "@/lib/tools"
import { readClientScreen } from "@/server/clients/read-client-work"

// One approved screen as an outside client reads it: plain text, locked, with
// Export PDF and no comments, change notes or document control people.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; toolId: string }>
}) {
  const { projectId, toolId } = await params

  const { project, phase, tool, values, around } = await orNotFound(
    readClientScreen({
      ctx: await myContext(),
      input: { projectId, toolId },
    })
  )

  return (
    <AppFrame
      current={SHARED_PATH}
      exports={{ pdf: sharedScreenPdfPath(project.id, tool.id) }}
    >
      <ToolSheet
        head={
          <LookToolHead
            title={toolTitle({ toolId: tool.id, name: tool.name })}
            state="locked"
            back={{ href: sharedProjectPath(project.id), name: "Overview" }}
            project={{
              name: project.title,
              route: project.route,
              code: project.code,
            }}
            isAlone
            control={[]}
          />
        }
      >
        <VersionNote
          text={clientApprovedLine(phase)}
          backTo={sharedPhasePath(project.id, phase.workbook)}
          backLabel={phase.name}
        />
        <SharedRecordScreen
          projectId={project.id}
          tool={tool}
          // SAFETY: approved payloads were validated against the tool's
          // definition when written.
          values={values as FormValues}
          around={around}
          fileBase={sharedFilesBase(project.id)}
        />
      </ToolSheet>
    </AppFrame>
  )
}
