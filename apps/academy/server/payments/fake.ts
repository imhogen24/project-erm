import type { Found, PageAsked, PaymentProvider } from "./provider"
import { PaymentProviderError } from "./provider-error"

// A provider for tests. It keeps the pages it was asked for, and says of a reference
// what the test told it to.
export function createFakeProvider() {
  const pages: PageAsked[] = []
  const answers = new Map<string, Found>()
  const lookedUp: string[] = []
  let isDown = false

  const provider: PaymentProvider = {
    openPage(asked) {
      if (isDown) {
        return Promise.reject(new PaymentProviderError("timeout"))
      }

      pages.push(asked)

      return Promise.resolve({ url: `https://pay.example/${asked.reference}` })
    },
    lookUp(reference) {
      lookedUp.push(reference)

      return isDown
        ? Promise.reject(new PaymentProviderError("timeout"))
        : Promise.resolve(answers.get(reference) ?? { state: "left" })
    },
  }

  return {
    ...provider,
    pages,
    lookedUp,
    answer(reference: string, found: Found) {
      answers.set(reference, found)
    },
    // As if the person paid what the page asked for, or `paid` in its place.
    pay(
      reference: string,
      paid: Partial<Extract<Found, { state: "paid" }>> = {}
    ) {
      answers.set(reference, {
        state: "paid",
        amount: pages.find((page) => page.reference === reference)?.amount ?? 0,
        currency: "GHS",
        method: "mobile_money",
        paidAt: new Date("2027-04-24T10:00:00Z"),
        ...paid,
      })
    },
    setDown(down: boolean) {
      isDown = down
    },
  }
}

export type FakeProvider = ReturnType<typeof createFakeProvider>
