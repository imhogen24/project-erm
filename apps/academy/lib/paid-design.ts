import { closingFeeMessages } from "./closing-payment"

// GHS 320 of a research project also pays for one design project started from it.

export type DesignFacts = {
  // Started from a research project, on a route that is not research itself.
  isDesignOfResearch: boolean
  // The research project bought both, and nothing of that is left to pay.
  isPaid: boolean
  // No other project uses the place, or the one that did was closed early.
  isPlaceFree: boolean
  isLastPhaseOpen: boolean
  // Of a fee of its own, in pesewas.
  counted: number
}

// Why the paid design is not for this project, or undefined when it is.
export function whyNotCovered({
  isDesignOfResearch,
  isPaid,
  isPlaceFree,
  isLastPhaseOpen,
  counted,
}: DesignFacts): string | undefined {
  if (!isDesignOfResearch || !isPaid || !isLastPhaseOpen) {
    return closingFeeMessages.noPaidDesign
  }

  if (!isPlaceFree) {
    return closingFeeMessages.designUsed
  }

  return counted > 0 ? closingFeeMessages.partPaid : undefined
}

export const paidWith = (requestId: string) => `Paid with ${requestId}`

export const hasPaidText = (requestId: string) =>
  `${requestId} has paid for one linked design project.`
