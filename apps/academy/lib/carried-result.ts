import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { allDesignTracks } from "@/lib/project-routes"
import {
  AT_LEAST,
  AT_MOST,
  BETWEEN,
  ederProperties,
  EXACTLY,
  IS,
  PRIORITIES,
} from "@/workbooks/02A/fixed-rows"

// What a result of approved work carries into the project it starts, in one shape
// for every source. It is checked when it is saved and when it is read. The
// workbook of the source makes it (workbooks/results.ts).

const words = z.string().trim().min(1)

const priority = z.enum(
  // SAFETY: Object.keys gives the keys of PRIORITIES, which is a constant.
  Object.keys(PRIORITIES) as (keyof typeof PRIORITIES)[]
)

const fact = z.strictObject({
  key: words,
  label: words,
  value: z.union([words, z.number()]),
  unit: words.optional(),
})

const requirement = z.strictObject({ statement: words, priority })

const aboutTarget = {
  property: z.enum(ederProperties),
  parameter: words,
  unit: words.optional(),
  priority,
}

// The cells of a target are those of a specification in 02A, and each comparison
// has only its own.
const target = z.discriminatedUnion("comparison", [
  z.strictObject({
    ...aboutTarget,
    comparison: z.enum([AT_LEAST, AT_MOST, EXACTLY]),
    target: z.number(),
  }),
  z.strictObject({
    ...aboutTarget,
    comparison: z.literal(BETWEEN),
    target: z.number(),
    upTo: z.number(),
  }),
  z.strictObject({
    ...aboutTarget,
    comparison: z.literal(IS),
    targetText: words,
  }),
])

const carriedResult = z.strictObject({
  // Such as EQ-02. One ID names one result of a project.
  id: words,
  name: words,
  // What it must do, in one line.
  duty: words,
  // The route it becomes.
  track: z.enum(allDesignTracks),
  problemStatement: words,
  background: words,
  facts: z.array(fact),
  requirements: z.array(requirement),
  targets: z.array(target),
})

export type CarriedResult = z.output<typeof carriedResult>

export type CarriedFact = CarriedResult["facts"][number]

export type CarriedRequirement = CarriedResult["requirements"][number]

export type CarriedTarget = CarriedResult["targets"][number]

export const readCarried = (stored: JsonObject): CarriedResult =>
  carriedResult.parse(stored)

// The same, as it is saved.
export const toStore = (carried: CarriedResult): JsonObject =>
  z.record(z.string(), z.json()).parse(readCarried(carried))
