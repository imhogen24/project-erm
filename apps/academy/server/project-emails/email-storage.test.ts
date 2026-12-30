import { getApp } from "@imhogen/engine/app-definition"
import { storeOf } from "@imhogen/engine/files/storage"
import { afterEach, describe, expect, it, vi } from "vitest"

import { emailStorage } from "./email-storage"

const TOKEN = "a-token"

function chosen(settings: {
  NODE_ENV: string
  UPLOADTHING_TOKEN: string
  VERCEL_ENV?: string
}) {
  vi.stubEnv("NODE_ENV", settings.NODE_ENV)
  vi.stubEnv("UPLOADTHING_TOKEN", settings.UPLOADTHING_TOKEN)
  vi.stubEnv("VERCEL_ENV", settings.VERCEL_ENV ?? "")

  return emailStorage() === getApp().storages() ? "uploadthing" : "disk"
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("emailStorage", () => {
  it("uses UploadThing when deployed, also without a token, so that it fails loudly", () => {
    expect(chosen({ NODE_ENV: "production", UPLOADTHING_TOKEN: "" })).toBe(
      "uploadthing"
    )
    expect(
      chosen({
        NODE_ENV: "production",
        UPLOADTHING_TOKEN: TOKEN,
        VERCEL_ENV: "preview",
      })
    ).toBe("uploadthing")
  })

  it("uses UploadThing in development with a token", () => {
    expect(chosen({ NODE_ENV: "development", UPLOADTHING_TOKEN: TOKEN })).toBe(
      "uploadthing"
    )
  })

  it("uses the disk in development without a token, or with one left encrypted", () => {
    expect(chosen({ NODE_ENV: "development", UPLOADTHING_TOKEN: "" })).toBe(
      "disk"
    )
    expect(
      chosen({ NODE_ENV: "development", UPLOADTHING_TOKEN: "encrypted:BHB9" })
    ).toBe("disk")
  })

  it("uses the disk in the app under test, whatever the token is", () => {
    for (const token of ["", "encrypted:BHB9", TOKEN]) {
      expect(chosen({ NODE_ENV: "test", UPLOADTHING_TOKEN: token })).toBe(
        "disk"
      )
    }
  })

  it("stores, reads and removes a PDF on the disk", async () => {
    vi.stubEnv("NODE_ENV", "test")

    const uploadthing = storeOf(emailStorage(), "uploadthing")

    const key = await uploadthing.write(
      "a.pdf",
      "application/pdf",
      Buffer.from("%PDF-1")
    )

    expect((await uploadthing.read(key)).toString()).toBe("%PDF-1")
    await uploadthing.remove(key)
    await expect(uploadthing.read(key)).rejects.toThrow()
    await expect(uploadthing.read("../etc/passwd")).rejects.toThrow(
      "Not a local email file key"
    )
  })
})
