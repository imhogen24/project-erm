import { redirect } from "next/navigation"

import { myContext } from "@/lib/projects"
import { startPathOf } from "@/server/projects/start-path"

// Where the person starts (startPathOf).
export default async function Page() {
  redirect(await startPathOf(await myContext()))
}
