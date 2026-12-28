import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"

import { AppFrame } from "@/components/app-frame"
import { FinishedMachineBoxes } from "@/components/linked/finished-machine-boxes"
import { machineTitle } from "@/lib/finished-machine"
import { linkedPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { readFinished } from "@/server/linked/read-finished"

// The size and the parts list a finished custom machine sent back. Everyone on the
// process project reads them, and there is no such page for a machine that sent nothing.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; resultId: string }>
}) {
  const { projectId, resultId } = await params
  const opened = await enterProject(projectId)

  const machine = await orNotFound(
    readFinished({ ctx: await myContext(), input: { projectId, resultId } })
  )

  return (
    <AppFrame project={opened} current={linkedPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={linkedPath(projectId)}>Linked projects</BackLink>
        }
        title={machineTitle(machine)}
      >
        <FinishedMachineBoxes machine={machine} />
      </PageSheet>
    </AppFrame>
  )
}
