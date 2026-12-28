import { expect, type Locator, type Page } from "./test"

export const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

declare global {
  interface Window {
    // Set by keepScenes, on the pages of a test.
    keepScene: (text: string) => Promise<void>
  }
}

const EMPTY = JSON.stringify({
  type: "excalidraw",
  elements: [],
  appState: {},
  files: {},
})

// Keeps the last scene a canvas uploads and gives it back when the canvas opens again,
// so a test sees what was really saved. Comes after standInForUploadThing.
export async function keepScenes(page: Page) {
  let scene = EMPTY

  await page.exposeFunction("keepScene", (text: string) => {
    scene = text
  })
  await page.addInitScript(() => {
    // The canvas then asks for a file with an ordinary input, which a test can answer.
    Reflect.deleteProperty(window, "showOpenFilePicker")
    Reflect.deleteProperty(Window.prototype, "showOpenFilePicker")

    // The browser gives a test no body of an upload that holds a file.
    const send = XMLHttpRequest.prototype.send

    XMLHttpRequest.prototype.send = function (body) {
      if (body instanceof FormData) {
        for (const part of body.values()) {
          if (part instanceof File && part.type.includes("json")) {
            void part.text().then((text) => window.keepScene(text))
          }
        }
      }

      send.call(this, body)
    }
  })
  await page.route("**/api/files/**", (route) =>
    route.request().url().includes("content=1")
      ? route.fulfill({ contentType: "application/json", body: scene })
      : route.fulfill({ contentType: "image/png", body: PIXEL })
  )

  return {
    // How many pictures the last saved scene holds.
    pictures: () =>
      // SAFETY: Excalidraw's own scene.
      (
        JSON.parse(scene) as {
          elements: { type: string; isDeleted?: boolean }[]
        }
      ).elements.filter(({ type, isDeleted }) => type === "image" && !isDeleted)
        .length,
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
