import type { JsonObject } from "@/db/schema"
import type { FormValues } from "@imhogen/engine/fields/values"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

// Whether a review with an approver holds the answer that sends earlier
// work back (`sendsBackTo`), such as D3.8 with the funds not fully
// accounted for. It cannot be approved then: the approver's Send back locks
// it and reopens that work instead. A review whose writer sends it back
// on submit (`onSubmit`) never waits for the approver with that answer.
export function answersSendBack(
  tool: Pick<ToolDefinition, "sendsBackTo" | "locksOnSubmit">,
  payload: JsonObject | FormValues
): boolean {
  const back = tool.sendsBackTo

  return (
    !tool.locksOnSubmit &&
    back !== undefined &&
    !back.onSubmit &&
    payload[back.field] === back.is
  )
}

// Whether submitting the record locks it at once and sends the earlier work
// back, without the approver: the writer's answer sends it back and the
// review says the writer does (`onSubmit`), such as D6.9 with a check Fail.
export function sendsBackOnSubmit(
  tool: Pick<ToolDefinition, "sendsBackTo">,
  payload: JsonObject | FormValues
): boolean {
  const back = tool.sendsBackTo

  return back?.onSubmit === true && payload[back.field] === back.is
}
