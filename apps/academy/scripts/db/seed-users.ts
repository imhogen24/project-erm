import { assertLocal } from "@/db/local"

// Puts the test accounts and their projects into a local database. It adds
// nobody yet: the issue that brings sign-up adds the first accounts here. Every
// step must be safe to run again, because `bun run dev` runs this on each start.
export async function seed(url: string): Promise<void> {
  assertLocal(url, "seed")
}
