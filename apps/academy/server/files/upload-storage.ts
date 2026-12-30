import type { FileStorage } from "@imhogen/engine/files/storage"

// How long a link opens a file, and how long an upload may start at its address.
export const OPENS_FOR_MINUTES = 5

export const STARTS_WITHIN_MINUTES = 15

export type FileDetails = { name: string; type: string }

// The address the browser sends a file to with PUT, and the headers it sends with it.
export type UploadAddress = { url: string; headers: Record<string, string> }

// A storage the browser sends files to itself, past the app's server: Cloudflare R2, or
// the folder on the disk that stands in for it.
export type UploadStorage = FileStorage & {
  // An address that takes this one file, of this type and size, once.
  uploadAddress(
    key: string,
    file: { type: string; size: number },
    now?: Date
  ): Promise<UploadAddress>
  // The size of what is stored under a key, or undefined when nothing is.
  sizeOf(key: string): Promise<number | undefined>
  // Copies a file that arrived to where it stays, with its name and type.
  keep(from: string, to: string, details: FileDetails): Promise<void>
}
