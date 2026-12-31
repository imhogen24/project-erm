// The tools and the app definition, which say who may write a screen.
import "@/lib/tools"
import { finishUpload } from "@/server/files/uploads"

// Asked once a file was sent: keeps it and gives its ID.
export const POST = (request: Request) => finishUpload(request)
