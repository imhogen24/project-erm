import { getStoredFile, putStoredFile } from "@/server/files/stored-files"

// The storage of development and tests, in place of Cloudflare R2. The proxy leaves this
// address alone, as it would cut a body over 10 MB: each address is signed and checked
// here instead.
export const GET = (request: Request) => getStoredFile(request)

export const PUT = (request: Request) => putStoredFile(request)
