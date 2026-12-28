"use server"

import type { AboutFields, PictureFields } from "@/lib/portfolio"
import { runChange, type SaveResult } from "@/lib/run-change"
// The tools, whose approved drawings may be picked.
import "@/lib/tools"
import { saveAbout, savePictures } from "@/server/portfolio/edit-portfolio"
import { hideMyName, showMyName } from "@/server/portfolio/portfolio-names"
import { sharePortfolio, stopSharing } from "@/server/portfolio/share-portfolio"
import { agreeToReuse, takeBackReuse } from "@/server/portfolio/template-reuse"

// Each change checks on the server what the signed-in person may do. Nobody is named by
// a caller: a name is always the person's own.

export async function sharePortfolioAction(
  projectId: string
): Promise<SaveResult> {
  return runChange((ctx) => sharePortfolio({ ctx, input: { projectId } }))
}

export async function stopSharingAction(
  projectId: string
): Promise<SaveResult> {
  return runChange((ctx) => stopSharing({ ctx, input: { projectId } }))
}

export async function showMyNameAction(projectId: string): Promise<SaveResult> {
  return runChange((ctx) => showMyName({ ctx, input: { projectId } }))
}

export async function hideMyNameAction(projectId: string): Promise<SaveResult> {
  return runChange((ctx) => hideMyName({ ctx, input: { projectId } }))
}

export async function agreeToReuseAction(
  projectId: string
): Promise<SaveResult> {
  return runChange((ctx) => agreeToReuse({ ctx, input: { projectId } }))
}

export async function takeBackReuseAction(
  projectId: string
): Promise<SaveResult> {
  return runChange((ctx) => takeBackReuse({ ctx, input: { projectId } }))
}

export async function saveAboutAction(
  projectId: string,
  revision: number,
  { about }: AboutFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    saveAbout({ ctx, input: { projectId, revision, about } })
  )
}

export async function savePicturesAction(
  projectId: string,
  revision: number,
  { pictures }: PictureFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    savePictures({ ctx, input: { projectId, revision, pictures } })
  )
}
