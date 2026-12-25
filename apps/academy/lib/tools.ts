// Academy's engine setup: its app definition and its record hooks. Next.js
// gives each route its own copy of the modules, so every screen, action and
// job that uses the engine imports this first. instrumentation.ts also loads it
// as the server starts. Academy has no tools yet: the first one is registered
// here, as the ERM's are in apps/erm/lib/tools.ts.
import "@/server/app-definition"

import { defineRecordHooks } from "@imhogen/engine/records/hooks"

defineRecordHooks({})
