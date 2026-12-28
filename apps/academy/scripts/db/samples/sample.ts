import type { Database } from "@/db"

import type { Preview } from "../preview"
import type {
  SeedPerson,
  SeedProject,
  SeedReview,
  SeedScreens,
  SeedWorkspace,
} from "../seed-data"

// A sample project with everything that belongs to it, in a file of its own. Two
// issues that each add one then touch no line of each other.
export type Sample = {
  project: SeedProject
  // A second project of the same issue, such as the same screens on another route, with
  // the ID of the first and "-2".
  alsoProject?: SeedProject
  // Only people and workspaces that no other sample has.
  people?: SeedPerson[]
  workspaces?: SeedWorkspace[]
  // What the team filled in, and how far its first phase is.
  screens?: SeedScreens[]
  reviews?: SeedReview[]
  // The screens of the phase that opened after an approval.
  nextScreens?: SeedScreens[]
  // Anything else, through the app's own functions. It runs last, on every start
  // of the app, so it must be safe to run again.
  more?: (
    database: Database,
    idOf: (email: string) => Promise<string>
  ) => Promise<void>
  // What to look at, for docs/ACADEMY_TEST_ACCOUNTS/_.md.
  previews: Preview[]
}
