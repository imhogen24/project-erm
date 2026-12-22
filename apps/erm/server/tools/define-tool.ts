// The ERM's tools are written with the engine's tool definitions, checked
// against the ERM's own roles, tracks, workbooks and running numbers. This
// module loads the ERM's app definition first, so import it rather than the
// engine's.
import "@/server/app-definition"

export * from "@imhogen/engine/tools/define-tool"

export { workbooks, type Workbook } from "@/server/app-definition"
