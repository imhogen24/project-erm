import type { Reader } from "@imhogen/engine/permissions"

import type { Project } from "@/server/projects/with-project"

// STAND-IN. RDP-385 (open only the thesis after a bad result) brings this file with the
// real function, by this very name, path and shape. When the two meet, take that
// issue's file whole and drop this one. Until then no project can end a phase with a
// thesis-only pass, so nothing blocks one.
//
// Why this project may not feed a linked project, as the sentence to show, or
// undefined. Whoever starts one asks this inside that change, with the project locked.
export const whyNotLinked: (
  database: Reader,
  project: Pick<Project, "id" | "serviceTrack">
) => Promise<string | undefined> = async () => undefined
