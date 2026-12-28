import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray, isNull } from "drizzle-orm"

import { people, projectPhases, projects, testPlanReviews } from "@/db/schema"

// The test plans of these projects that wait for their supervisor, the longest wait
// first: only of projects under way, while the phase is open. An edit takes a request
// back as it is saved (take-back.ts), so each is about the plan as it is.
export const waitingPlansOf = async (
  database: Reader,
  projectIds: readonly string[]
) =>
  projectIds.length === 0
    ? []
    : database
        .select({
          id: testPlanReviews.id,
          workbook: testPlanReviews.workbook,
          askedAt: testPlanReviews.askedAt,
          askedBy: people.name,
          project: {
            id: projects.id,
            name: projects.name,
            code: projects.requestId,
            track: projects.serviceTrack,
          },
        })
        .from(testPlanReviews)
        .innerJoin(projects, eq(projects.id, testPlanReviews.projectId))
        .innerJoin(people, eq(people.id, testPlanReviews.askedBy))
        .innerJoin(
          projectPhases,
          and(
            eq(projectPhases.projectId, testPlanReviews.projectId),
            eq(projectPhases.workbook, testPlanReviews.workbook)
          )
        )
        .where(
          and(
            inArray(testPlanReviews.projectId, [...projectIds]),
            isNull(testPlanReviews.decision),
            isNull(testPlanReviews.replacedAt),
            eq(projectPhases.state, "open"),
            eq(projects.status, "active")
          )
        )
        .orderBy(asc(testPlanReviews.askedAt), asc(testPlanReviews.id))
