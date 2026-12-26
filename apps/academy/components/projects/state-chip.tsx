import { projectStateNames, type ProjectState } from "@/lib/project-state"

// Setting up is orange, as it needs someone; Ready and Closed are quiet.
export function StateChip({ state }: { state: ProjectState }) {
  return (
    <span data-open={state === "setting_up"} className="status-chip w-fit">
      {projectStateNames[state]}
    </span>
  )
}
