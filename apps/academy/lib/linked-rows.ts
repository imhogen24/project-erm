import type { CarriedResult } from "@/lib/carried-result"
import type { Phase } from "@/lib/project-routes"
import type { ProjectState } from "@/lib/project-state"

export type ResultStatus = "waiting" | "started" | "finished"

// One result of a project's approved work, with what became of it.
export type ProjectResult = {
  result: CarriedResult
  phase: Phase
  // The number of the approved work it is read from.
  version: number
  status: ResultStatus
  // Its phase is open, or in review, for a change: nothing of it can start.
  isChanging: boolean
  // It has a project, and the approved work names it no more.
  isGone: boolean
  // Its project, while that is under way or completed.
  linked?: {
    projectId: string
    title: string
    code: string
    state: ProjectState
  }
}

// The same as one person sees it.
export type LinkedRow = ProjectResult & {
  // Whether they hold a role on its project, so may open it.
  mayOpen: boolean
  // For a machine that is finished: what it sends back can be read, or why it sends
  // nothing.
  sentBack?: { refused?: string }
  // For the leader, on a result that waits. Off while `refused` says why.
  start?: { refused?: string }
}

// The linked design a research project has paid for: the project that uses it, if one does,
// with its address only for someone on it.
export type PaidDesignShown = {
  usedBy?: { code: string; projectId?: string }
}
