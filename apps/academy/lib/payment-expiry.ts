// After this many hours a payment that was started and not finished has expired. The server
// (server/closing-fee/payment-rows.ts) and the public texts (lib/texts/) both read it here.
export const PAYMENT_EXPIRES_AFTER_HOURS = 72
