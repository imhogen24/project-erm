import { z } from "zod"

import { recordOf } from "./data"
import { expect, type Locator, type Page } from "./test"

export const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

const sceneSchema = z.object({
  elements: z.array(
    z.object({
      type: z.string(),
      isDeleted: z.boolean().optional(),
      fileId: z.string().nullish(),
    })
  ),
  files: z.record(z.string(), z.object({ mimeType: z.string() })).optional(),
})

export type Scene = z.output<typeof sceneSchema>

// What is drawn on a canvas a screen holds, by the reference of its file, read through
// the app as the canvas reads it when it opens again.
export async function sceneAt(
  page: Page,
  projectId: string,
  toolId: string,
  reference: string
): Promise<Scene> {
  const record = await recordOf(projectId, toolId)

  const answer = await page.request.get(
    `/api/files/${record!.id}?${new URLSearchParams({ ref: reference, content: "1" })}`
  )

  expect(answer.status()).toBe(200)

  return sceneSchema.parse(await answer.json())
}

const drawingSchema = z.object({ scene: z.string() })

// How many things of a type, such as "image", the saved drawing of a field holds.
export async function countIn(
  page: Page,
  projectId: string,
  toolId: string,
  key: string,
  type: string
): Promise<number> {
  const record = await recordOf(projectId, toolId)
  const drawing = drawingSchema.safeParse(record?.payload[key])

  if (!drawing.success) {
    return 0
  }

  const { elements } = await sceneAt(
    page,
    projectId,
    toolId,
    drawing.data.scene
  )

  return elements.filter((each) => each.type === type && !each.isDeleted).length
}

// Lets a test give the canvas of a field a picture, and count the pictures it was really
// saved with.
export async function keepScenes(
  page: Page,
  projectId: string,
  toolId: string,
  key: string
) {
  await page.addInitScript(() => {
    // The canvas then asks for a file with an ordinary input, which a test can answer.
    Reflect.deleteProperty(window, "showOpenFilePicker")
    Reflect.deleteProperty(Window.prototype, "showOpenFilePicker")
  })

  return {
    pictures: () => countIn(page, projectId, toolId, key, "image"),
  }
}

// Puts a picture on the open canvas and saves it.
export async function addPicture(page: Page, dialog: Locator, x = 300) {
  const canvas = dialog.locator("canvas.interactive")

  await expect(canvas).toBeVisible({ timeout: 60_000 })

  const box = (await canvas.boundingBox())!
  const chooser = page.waitForEvent("filechooser")

  await dialog.getByTitle(/^Insert image/).click()
  await (
    await chooser
  ).setFiles({ name: "photo.png", mimeType: "image/png", buffer: PIXEL })
  // The picture hangs on the pointer once it is read, and a click before that is lost.
  await expect(canvas).toHaveAttribute("style", /cursor: url/)
  await page.mouse.click(box.x + x, box.y + 250)
  // Placed, it is selected and can be deleted.
  await expect(dialog.getByTitle("Delete")).toBeVisible()
  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
}
