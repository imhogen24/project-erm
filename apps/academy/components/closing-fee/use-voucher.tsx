"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { useFocusAfter } from "@/components/phases/change-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { TextField } from "@/components/projects/text-field"
import { applyVoucherAction } from "@/lib/closing-fee-actions"
import { voucherCodeFields, type VoucherCodeFields } from "@/lib/voucher-fields"

import { FEE_STATE_ID } from "./fee-state-id"

function CodeForm({ projectId, save }: { projectId: string; save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<VoucherCodeFields>({
      resolver: zodResolver(voucherCodeFields),
      defaultValues: { code: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => applyVoucherAction(projectId, values),
      ({ code }) =>
        code?.[0] &&
        setError("code", { message: code[0] }, { shouldFocus: true })
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Use voucher"
      busyButton="Saving…"
      onSubmit={submit}
    >
      <TextField
        required
        control={control}
        name="code"
        label="Voucher code"
        placeholder="XXXX-XXXX-XXXX"
      />
    </DialogForm>
  )
}

const AFTER_USING = [FEE_STATE_ID]

// Settles the fee with the code of the team's department. No button is left then, so the
// focus goes on to the state.
export function UseVoucher({ projectId }: { projectId: string }) {
  const { saving, onClose } = useReadAgain(useFocusAfter(AFTER_USING))

  return (
    <FormDialog
      title="Use a voucher"
      description="It pays the whole closing fee of this project."
      trigger={<Button variant="secondary">Use a voucher</Button>}
      onClose={onClose}
    >
      {(save) => <CodeForm projectId={projectId} save={saving(save)} />}
    </FormDialog>
  )
}
