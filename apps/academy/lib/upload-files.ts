import type { JsonObject } from "@imhogen/engine/db/schema"
import type { uploadThrough } from "@imhogen/ui/lib/upload"
import { z } from "zod"

type UploadFiles = Parameters<typeof uploadThrough>[0]

const startedSchema = z.object({
  uploads: z.array(
    z.object({
      url: z.string(),
      headers: z.record(z.string(), z.string()),
      ticket: z.string(),
    })
  ),
})

type Started = z.output<typeof startedSchema>["uploads"][number]

const finishedSchema = z.object({ id: z.string(), name: z.string() })

const refusedSchema = z.object({ message: z.string() })

// How long to wait before each new try to finish an upload, in milliseconds.
const TRY_AGAIN_AFTER = [1000, 3000]

const post = (address: string, body: JsonObject) =>
  fetch(address, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

// What the app answered, or an error with its words when it refused.
async function answerOf<Answer>(
  response: Response,
  schema: z.ZodType<Answer>
): Promise<Answer> {
  const body: unknown = await response.json().catch(() => undefined)

  if (!response.ok) {
    throw new Error(
      refusedSchema.safeParse(body).data?.message ?? "Upload refused"
    )
  }

  return schema.parse(body)
}

// Sends one file to the storage. Not with `fetch`, which does not tell how much was sent.
function put(
  file: File,
  { url, headers }: Started,
  onProgress: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()

    request.open("PUT", url)

    for (const [name, value] of Object.entries(headers)) {
      request.setRequestHeader(name, value)
    }

    request.upload.addEventListener("progress", ({ loaded, total }) =>
      onProgress(total > 0 ? (loaded / total) * 100 : 0)
    )
    request.addEventListener("load", () => {
      // 412: the file is already there, such as when the browser sent it twice.
      if (
        (request.status >= 200 && request.status < 300) ||
        request.status === 412
      ) {
        resolve()
      } else {
        reject(new Error(`The file was not taken: ${request.status}`))
      }
    })

    for (const event of ["error", "abort", "timeout"]) {
      request.addEventListener(event, () =>
        reject(new Error("The file was not sent"))
      )
    }

    request.send(file)
  })
}

// Finishes an upload. It gives the same file however often it is asked, so after a network
// error or a mistake of the server it is asked again.
async function finish(ticket: string) {
  for (const wait of TRY_AGAIN_AFTER) {
    const response = await post("/api/uploads/finish", { ticket }).catch(
      () => undefined
    )

    if (response && response.status < 500) {
      return answerOf(response, finishedSchema)
    }

    await new Promise((resolve) => setTimeout(resolve, wait))
  }

  return answerOf(await post("/api/uploads/finish", { ticket }), finishedSchema)
}

// Sends files straight from the browser to the storage: the app says where to send each
// file, and keeps it once it arrived (server/files/uploads.ts).
async function send(
  target: JsonObject,
  files: readonly File[],
  onUploadProgress: Parameters<UploadFiles>[1]["onUploadProgress"]
) {
  const { uploads } = await answerOf(
    await post("/api/uploads", {
      ...target,
      files: files.map(({ name, type, size }) => ({ name, type, size })),
    }),
    startedSchema
  )

  return Promise.all(
    files.map(async (file, index) => {
      const upload = uploads[index]

      if (!upload) {
        throw new Error("Upload refused")
      }

      await put(file, upload, (progress) =>
        onUploadProgress({ file, progress })
      )

      return {
        type: upload.headers["content-type"] ?? file.type,
        serverData: await finish(upload.ticket),
      }
    })
  )
}

// Uploads files to a screen of a project.
export const uploadFiles: UploadFiles = (
  kind,
  { files, input: { projectId, toolId }, onUploadProgress }
) => send({ kind, projectId, toolId }, files, onUploadProgress)

// Uploads the picture beside somebody's feedback about Academy, which is of no project.
export async function uploadScreenshot(
  file: File,
  onProgress: (percent: number) => void
): Promise<{ id: string; name: string }> {
  const [sent] = await send(
    { kind: "feedbackScreenshot" },
    [file],
    ({ progress }) => onProgress(Math.floor(progress))
  )

  return sent!.serverData
}
