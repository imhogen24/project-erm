import { myContext } from "@/lib/projects"
import type { ProjectHere } from "@/server/kept-pages/may-open"
import { readKept } from "@/server/kept-pages/read-kept"

// What the signed-in person has open in the project whose page is `here`, and all they
// pinned, for the frame of a page that let them in.
export const loadMyKept = async (here?: ProjectHere) =>
  readKept({ ctx: await myContext(), here })
