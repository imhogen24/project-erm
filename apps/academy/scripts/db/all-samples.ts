import { samples as ownFiles } from "./samples"
import {
  seededNextScreens,
  seededPeople,
  seededProjects,
  seededReviews,
  seededScreens,
  seededWorkspaces,
} from "./seed-data"

// The first samples, which are in seed-data.ts, with those that have a file of
// their own. The tests of the first ones leave the others out, so that a new
// sample never changes what they list and count.
export function withSamples(samples = ownFiles) {
  return {
    people: [...seededPeople, ...samples.flatMap(({ people = [] }) => people)],
    workspaces: [
      ...seededWorkspaces,
      ...samples.flatMap(({ workspaces = [] }) => workspaces),
    ],
    projects: [
      ...seededProjects,
      ...samples.flatMap(({ project, alsoProject }) => [
        project,
        ...(alsoProject ? [alsoProject] : []),
      ]),
    ],
    screens: [
      ...seededScreens,
      ...samples.flatMap(({ screens = [] }) => screens),
    ],
    nextScreens: [
      ...seededNextScreens,
      ...samples.flatMap(({ nextScreens = [] }) => nextScreens),
    ],
    reviews: [
      ...seededReviews,
      ...samples.flatMap(({ reviews = [] }) => reviews),
    ],
    more: samples.flatMap(({ more }) => more ?? []),
  }
}
