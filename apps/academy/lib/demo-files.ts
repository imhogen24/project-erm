// Public file paths for the drawings in the demo project. Kept separate from
// server code so the client component can resolve file references without
// touching /api/files/.

const demoPictures = {
  "system-boundary": {
    scene: "file:00000000-0000-4000-8000-000000000101",
    image: "file:00000000-0000-4000-8000-000000000102",
  },
  "transformation-process": {
    scene: "file:00000000-0000-4000-8000-000000000201",
    image: "file:00000000-0000-4000-8000-000000000202",
  },
  "function-structure": {
    scene: "file:00000000-0000-4000-8000-000000000301",
    image: "file:00000000-0000-4000-8000-000000000302",
  },
  "concept-sketches": {
    scene: "file:00000000-0000-4000-8000-000000000401",
    image: "file:00000000-0000-4000-8000-000000000402",
  },
  "spatial-arrangement": {
    scene: "file:00000000-0000-4000-8000-000000000501",
    image: "file:00000000-0000-4000-8000-000000000502",
  },
  "organ-structure": {
    scene: "file:00000000-0000-4000-8000-000000000601",
    image: "file:00000000-0000-4000-8000-000000000602",
  },
} as const

export type DemoPicture = keyof typeof demoPictures

export function demoDrawing(picture: DemoPicture) {
  return demoPictures[picture]
}

const byReference: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(demoPictures).flatMap(([name, refs]) => [
    [refs.scene, `/seed-files/${name}.json`],
    [refs.image, `/seed-files/${name}.png`],
  ])
)

// Resolves a demo drawing reference directly to its public file in
// apps/academy/public/seed-files/, never /api/files/.
export function demoFileAddress(_recordId: string, reference: string): string {
  return byReference[reference] ?? ""
}
