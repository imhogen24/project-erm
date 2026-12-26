// Academy's engine setup, before the jobs that use the engine.
import "@/lib/tools"

import { inngestHandlers } from "@/server/inngest/serve"

export const { GET, POST, PUT } = inngestHandlers()
