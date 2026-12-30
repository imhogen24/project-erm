// The tools and the app definition, which say who may write a screen.
import "@/lib/tools"
import { startUploads } from "@/server/files/uploads"

// Asked before files are sent: where to send each one, and its ticket.
export const POST = (request: Request) => startUploads(request)
