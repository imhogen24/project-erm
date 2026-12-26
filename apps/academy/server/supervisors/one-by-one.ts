import { z } from "zod"

// A failed query carries Postgres's error, whose code is safe to log.
const databaseError = z.object({ cause: z.object({ code: z.string() }) })

// Does the same for each item of an hourly job, and returns the ids of those that
// failed. One that fails never stops the others. It is reported by its id and what
// kind of error it was, such as TypeError or 23514, and never by the message, which
// may quote a person's details.
export async function oneByOne<Item extends { id: string }>(
  name: string,
  items: readonly Item[],
  work: (item: Item) => Promise<void>
): Promise<string[]> {
  const failed: string[] = []

  for (const item of items) {
    try {
      await work(item)
    } catch (error) {
      const { data } = databaseError.safeParse(error)
      const kind = error instanceof Error ? error.name : "unknown error"

      console.error(`${name} ${item.id} failed: ${data?.cause.code ?? kind}`)
      failed.push(item.id)
    }
  }

  return failed
}
