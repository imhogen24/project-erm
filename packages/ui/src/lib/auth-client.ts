import { createAuthClient } from "better-auth/react"

// Same origin as the app, so no base URL is needed.
export const authClient = createAuthClient({
  fetchOptions: {
    // A lost connection throws. Answered as an error instead, every form shows
    // the message it has for one and can be sent again.
    customFetchImpl: (input, init) =>
      fetch(input, init).catch(() => new Response(null, { status: 503 })),
  },
})
