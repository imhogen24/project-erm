import type { JsonObject } from "@/db/schema"

export const RENDERING_EXECUTION = "RND.D1.1"

// The five KeyShot set-up stages each component passes through, as
// [key, label].
export const renderingStages = [
  ["cadPrep", "CAD Prep (STEP)"],
  ["sceneSetup", "Scene Set & Hierarchy"],
  ["materialMapping", "Material Mapping"],
  ["studioLighting", "Studio Lighting"],
  ["cameraFraming", "Camera & Framing"],
] as const

// RND.D1.1's render configuration as the sheet starts it: 4K on the GPU at
// 256 samples. The AE can change each.
export function renderingExecutionStart(): JsonObject {
  return {
    baseWidth: 3840,
    baseHeight: 2160,
    coreEngine: "GPU / CUDA",
    targetSamples: 256,
  }
}
