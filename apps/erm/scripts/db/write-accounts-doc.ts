// The ERM's app definition and record hooks, as the server loads them.
import "@/server/app-definition"
import "@/server/records/hooks"

import { mkdir, writeFile } from "node:fs/promises"
import { dirname } from "node:path"

import { ACCOUNTS_DOC, accountsDoc } from "./accounts-doc"

await mkdir(dirname(ACCOUNTS_DOC), { recursive: true })

await writeFile(ACCOUNTS_DOC, await accountsDoc())
