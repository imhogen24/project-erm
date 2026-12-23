// The ERM's app definition and record hooks, loaded in each worker before its
// tests, as instrumentation.ts loads them when the server starts.
import "@/server/app-definition"
import "@/server/records/hooks"
