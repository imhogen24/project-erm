// D11.1, Dispatch Schedule & Transport Waybill: the Logistics Officer
// records the truck, the driver and the cargo, the driver signs for the load
// on the officer's screen, and the officer signs to dispatch.
export const DISPATCH_WAYBILL = "D11.1"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

export const transportCompanies = ["IMHOGEN Internal", "Third-Party Logistics"]

// The sheet's fixed note above the two signatures.
export const custodyNote =
  "By signing below, the Driver acknowledges receipt of the above cargo in good visual condition and assumes responsibility for safe transport to the destination."
