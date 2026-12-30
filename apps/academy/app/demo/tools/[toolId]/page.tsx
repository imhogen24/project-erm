import type { FormValues } from "@imhogen/engine/fields/values"
import { notFound } from "next/navigation"

import { ToolSheet } from "@imhogen/ui/components/tool-sheet"
import { controlFacts } from "@imhogen/ui/lib/control-facts"
import { LookToolHead } from "@/components/look/tool-head"
import { DemoFrame } from "@/components/demo/demo-frame"
import { DemoRecordScreen } from "@/components/demo/demo-record-screen"
import {
  demoScreenView,
  DEMO_TITLE,
  DEMO_TRACK,
} from "@/lib/demo-project"
import {
  DEMO_PROJECT_ID,
  projectPath,
  toolPath,
} from "@/lib/project-paths"
import { routes } from "@/lib/project-routes"
import { toolTitle } from "@/lib/tool-id"

// One screen of the public demo (any of the 14 screens of 02A and 02B). Any
// other screen is not found.
export default async function DemoToolPage({
  params,
}: {
  params: Promise<{ toolId: string }>
}) {
  const { toolId } = await params
  const view = await demoScreenView(toolId)

  if (!view) {
    notFound()
  }

  return (
    <DemoFrame current={toolPath(DEMO_PROJECT_ID, toolId)}>
      <ToolSheet
        head={
          <LookToolHead
            title={toolTitle({ toolId, name: view.tool.name })}
            state={view.state}
            back={{ href: projectPath(DEMO_PROJECT_ID), name: "Overview" }}
            project={{ name: DEMO_TITLE, route: routes[DEMO_TRACK].name }}
            iteration={view.control.iteration}
            control={controlFacts(view.control)}
          />
        }
      >
        <DemoRecordScreen
          tool={view.tool}
          recordId={view.recordId}
          // SAFETY: the demo's sample payloads are validated against every
          // tool's definition.
          values={view.values as FormValues}
          around={view.around}
          threads={view.threads}
          tables={view.tables}
        />
      </ToolSheet>
    </DemoFrame>
  )
}
