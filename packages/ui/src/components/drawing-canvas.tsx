"use client"

import "@excalidraw/excalidraw/index.css"

import {
  Excalidraw,
  exportToBlob,
  serializeAsJSON,
} from "@excalidraw/excalidraw"
import type {
  BinaryFiles,
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
} from "@excalidraw/excalidraw/types"

import {
  MAX_DRAWING_IMAGE_BYTES,
  drawingImageTooBig,
  sceneHasContent,
} from "@imhogen/engine/fields/drawing-value"

// What the drawing field asks of the canvas once it is ready.
export type CanvasHandle = {
  // Whether anything was drawn, moved or removed since it opened.
  changed(): boolean
  // The canvas as a scene file and a PNG of it, or nothing when it is empty.
  files(): Promise<{ scene: Blob; image: Blob } | null>
}

type Props = {
  // The saved scene, as Excalidraw wrote it, or nothing for a blank canvas.
  scene?: ExcalidrawInitialDataState | null
  readOnly: boolean
  theme: "light" | "dark"
  onReady: (handle: CanvasHandle) => void
}

// A fingerprint of every element and its version, so a change shows.
function versionOf(api: ExcalidrawImperativeAPI) {
  return api
    .getSceneElementsIncludingDeleted()
    .map((element) => `${element.id}:${element.version}`)
    .join("|")
}

// An uploaded image's ID, as Excalidraw makes it by default: a SHA-1 of its
// bytes, so the same image twice is kept once. An image over 10 MB is
// refused, and Excalidraw shows why.
async function imageId(file: File) {
  if (file.size > MAX_DRAWING_IMAGE_BYTES) {
    throw new Error(drawingImageTooBig)
  }

  const digest = await crypto.subtle.digest("SHA-1", await file.arrayBuffer())

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("")
}

// Excalidraw shows a picture before it has read its file. A scene saved in between would
// hold a picture without its file, so saving waits for it, though never for long: a file
// that was lost earlier does not come.
async function picturesRead(api: ExcalidrawImperativeAPI) {
  const until = Date.now() + 5000

  const reading = () => {
    const files = api.getFiles()

    return api
      .getSceneElements()
      .some(
        (element) =>
          element.type === "image" &&
          element.status !== "error" &&
          !(element.fileId && files[element.fileId])
      )
  }

  while (reading() && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

// The Excalidraw canvas, loaded only in the browser (DrawingField). Its own
// toolbar is the one part of the ERM not drawn with shadcn
// (docs/UI_CONTEXT/_.md).
export default function DrawingCanvas({
  scene,
  readOnly,
  theme,
  onReady,
}: Props) {
  function ready(api: ExcalidrawImperativeAPI) {
    let opened: string | undefined

    // The scene settles after its first paint, so it is read on the next
    // frame as it opened.
    requestAnimationFrame(() => {
      opened = versionOf(api)
    })

    onReady({
      changed: () => opened !== undefined && versionOf(api) !== opened,
      async files() {
        await picturesRead(api)

        const elements = api.getSceneElements()

        if (!sceneHasContent(elements)) {
          return null
        }

        const appState = api.getAppState()
        const files: BinaryFiles = api.getFiles()

        const image = await exportToBlob({
          elements,
          appState: {
            ...appState,
            exportBackground: true,
            exportWithDarkMode: false,
            viewBackgroundColor: "#ffffff",
          },
          files,
          mimeType: "image/png",
          exportPadding: 16,
        })

        const json = serializeAsJSON(elements, appState, files, "local")

        return {
          scene: new Blob([json], { type: "application/json" }),
          image,
        }
      },
    })
  }

  return (
    <Excalidraw
      excalidrawAPI={ready}
      initialData={scene ?? undefined}
      viewModeEnabled={readOnly}
      theme={theme}
      generateIdForFile={imageId}
      UIOptions={{
        canvasActions: {
          changeViewBackgroundColor: false,
          export: false,
          loadScene: false,
          saveAsImage: false,
          saveToActiveFile: false,
          toggleTheme: false,
        },
      }}
    />
  )
}
