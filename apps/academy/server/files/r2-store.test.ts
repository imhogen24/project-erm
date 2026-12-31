import { AwsV4Signer } from "aws4fetch"
import { describe, expect, it, vi } from "vitest"

import { r2Store } from "./r2-store"

const ID = "0b6c1f3e-6f0a-4c39-9a51-0d8f6f0c2a11"

const settings = {
  endpoint: "https://account.r2.example/",
  bucket: "academy",
  accessKeyId: "key",
  secretAccessKey: "secret",
}

// R2 with these answers, one after the other. Nothing reaches the internet.
function storeWith(...answers: Response[]) {
  const request = vi.fn<typeof fetch>(async () => answers.shift()!)

  return { store: r2Store(settings, request), request }
}

const signedBy = (url: string) => {
  const { origin, pathname, searchParams } = new URL(url)

  return {
    at: origin + pathname,
    seconds: searchParams.get("X-Amz-Expires"),
    headers: searchParams.get("X-Amz-SignedHeaders"),
    signature: searchParams.get("X-Amz-Signature"),
    date: searchParams.get("X-Amz-Date")!,
  }
}

describe("the R2 store", () => {
  it("signs a link that opens a file for 5 minutes", async () => {
    const { store, request } = storeWith()
    const link = signedBy(await store.signedLink(`files/${ID}`))

    expect(link).toMatchObject({
      at: `https://account.r2.example/academy/files/${ID}`,
      seconds: "300",
      headers: "host",
      signature: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
    expect(request).not.toHaveBeenCalled()
  })

  it("signs the type, the size, one write and 15 minutes in the address of an upload", async () => {
    const { store } = storeWith()

    const { url, headers } = await store.uploadAddress(`incoming/${ID}`, {
      type: "image/png",
      size: 2048,
    })

    const address = signedBy(url)

    expect(address).toMatchObject({
      at: `https://account.r2.example/academy/incoming/${ID}`,
      seconds: "900",
      headers: "content-length;content-type;host;if-none-match",
    })
    expect(headers).toEqual({
      "content-type": "image/png",
      "if-none-match": "*",
    })

    // What R2 works out for a request with these headers.
    const signatureFor = async (sent: Record<string, string>) => {
      const plain = new URL(url)

      for (const name of new URL(url).searchParams.keys()) {
        if (name !== "X-Amz-Expires") {
          plain.searchParams.delete(name)
        }
      }

      const { url: signed } = await new AwsV4Signer({
        url: plain.toString(),
        method: "PUT",
        headers: sent,
        accessKeyId: "key",
        secretAccessKey: "secret",
        service: "s3",
        region: "auto",
        datetime: address.date,
        signQuery: true,
        allHeaders: true,
      }).sign()

      return signedBy(signed.toString()).signature
    }

    const right = { ...headers, "content-length": "2048" }

    expect(await signatureFor(right)).toBe(address.signature)

    const wrongs: Record<string, string>[] = [
      { "content-length": "2049" },
      { "content-type": "text/html" },
      { "if-none-match": "x" },
    ]

    for (const wrong of wrongs) {
      expect(await signatureFor({ ...right, ...wrong })).not.toBe(
        address.signature
      )
    }
  })

  it("tells the size of what arrived, and nothing for a file that did not", async () => {
    const { store, request } = storeWith(
      new Response(null, { headers: { "content-length": "2048" } }),
      new Response(null, { status: 404 }),
      new Response(null, { status: 403 }),
      new Response(null)
    )

    expect(await store.sizeOf(`incoming/${ID}`)).toBe(2048)
    expect(request.mock.calls[0]![1]).toMatchObject({ method: "HEAD" })
    expect(await store.sizeOf(`incoming/${ID}`)).toBeUndefined()
    await expect(store.sizeOf(`incoming/${ID}`)).rejects.toThrow("403")
    await expect(store.sizeOf(`incoming/${ID}`)).rejects.toThrow()
  })

  it("copies a file with its type, name and no caching set on the copy", async () => {
    const { store, request } = storeWith(
      new Response("<CopyObjectResult><ETag>x</ETag></CopyObjectResult>")
    )

    await store.keep(`incoming/${ID}`, `files/${ID}`, {
      name: 'Rig "A" (été)*.png',
      type: "image/png",
    })

    const [url, asked] = request.mock.calls[0]!
    const headers = new Headers(asked!.headers)

    expect(String(url)).toBe(`https://account.r2.example/academy/files/${ID}`)
    expect(asked!.method).toBe("PUT")
    expect(Object.fromEntries(headers)).toMatchObject({
      "x-amz-copy-source": `/academy/incoming/${ID}`,
      "x-amz-metadata-directive": "REPLACE",
      "content-type": "image/png",
      "cache-control": "private, no-store",
      "content-disposition": `inline; filename="Rig 'A' (_t_)*.png"; filename*=UTF-8''Rig%20%22A%22%20%28%C3%A9t%C3%A9%29%2A.png`,
    })
    expect(headers.get("authorization")).toContain(
      "cache-control;content-disposition;content-type;host"
    )
  })

  it("refuses a copy that answers 200 with an error in its body", async () => {
    const details = { name: "a.png", type: "image/png" }

    for (const answer of [
      new Response("<?xml version='1.0'?><Error><Code>SlowDown</Code></Error>"),
      new Response(""),
      new Response("", { status: 500 }),
    ]) {
      await expect(
        storeWith(answer).store.keep(`incoming/${ID}`, `files/${ID}`, details)
      ).rejects.toThrow("could not be copied")
    }
  })

  it("writes, reads and removes a file the app made", async () => {
    const { store, request } = storeWith(
      new Response(null),
      new Response("%PDF-1"),
      new Response(null, { status: 204 }),
      new Response(null, { status: 500 })
    )

    const key = await store.write(
      "a.pdf",
      "application/pdf",
      Buffer.from("%PDF-1")
    )

    expect(key).toMatch(/^files\/[0-9a-f-]{36}$/)
    expect((await store.read(key)).toString()).toBe("%PDF-1")
    await store.remove(key)
    expect(request.mock.calls.map(([, asked]) => asked!.method)).toEqual([
      "PUT",
      "GET",
      "DELETE",
    ])
    await expect(store.write("a.pdf", "x/y", Buffer.from(""))).rejects.toThrow(
      "could not be stored"
    )
  })
})
