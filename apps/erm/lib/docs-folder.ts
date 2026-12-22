import path from "node:path"

// The docs/ folder is shared by every app, so it sits at the repository root,
// two folders above this app.
export const docsFolder = path.resolve(import.meta.dirname, "../../../docs")
