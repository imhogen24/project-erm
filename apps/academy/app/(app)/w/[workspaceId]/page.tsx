import { AppFrame } from "@/components/app-frame"
import { YourProjects } from "@/components/your-projects"
import { enterWorkspace } from "@/lib/workspaces"

export default async function Page({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const { workspaceId } = await params
  const entered = await enterWorkspace(workspaceId)

  return (
    <AppFrame entered={entered}>
      <YourProjects />
    </AppFrame>
  )
}
