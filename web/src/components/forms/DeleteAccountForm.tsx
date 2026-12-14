"use client";

import { useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  DELETE_DETAILS_MAX,
  DELETE_REASONS,
  deleteAccountSchema,
  type DeleteAccountInput,
} from "@/lib/forms/delete-account";

const SIMULATED_DELAY_MS = 800;
const PROCESSING_DEADLINE = "30 días";

interface Receipt {
  requestNumber: string;
  email: string;
}

function newRequestNumber() {
  return `EL-${crypto.randomUUID().replaceAll("-", "").slice(0, 6).toUpperCase()}`;
}

export function DeleteAccountForm() {
  const [pending, setPending] = useState<DeleteAccountInput | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const receiptHeadingRef = useRef<HTMLHeadingElement>(null);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<DeleteAccountInput>({
    resolver: zodResolver(deleteAccountSchema),
    defaultValues: { email: "", reason: undefined, details: "", confirmed: false },
  });

  useEffect(() => {
    if (receipt) receiptHeadingRef.current?.focus();
  }, [receipt]);

  const detailsLength = useWatch({ control, name: "details" })?.length ?? 0;

  function askConfirmation(values: DeleteAccountInput) {
    setPending(values);
    setDialogOpen(true);
  }

  async function confirmDeletion() {
    if (!pending) return;
    setIsSending(true);
    await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));
    setReceipt({ requestNumber: newRequestNumber(), email: pending.email });
    setIsSending(false);
  }

  if (receipt) {
    return (
      <div
        role="status"
        className="rounded-xl border border-border bg-card p-6 text-card-foreground"
      >
        <CircleCheck aria-hidden className="size-6 text-success" />
        <h3
          ref={receiptHeadingRef}
          tabIndex={-1}
          className="mt-3 text-lg font-semibold outline-none"
        >
          Recibimos tu solicitud de eliminación
        </h3>
        <dl className="mt-4 space-y-3 text-sm">
          <div>
            <dt className="text-muted-foreground">Número de solicitud</dt>
            <dd className="font-mono text-base font-semibold">{receipt.requestNumber}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Cuenta</dt>
            <dd className="font-medium break-all">{receipt.email}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Plazo</dt>
            <dd>
              Procesaremos la solicitud en un máximo de {PROCESSING_DEADLINE}.
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">
          Guarda el número de solicitud. Si cambias de opinión antes de que
          termine el proceso, escríbenos citándolo y detendremos la eliminación.
        </p>
      </div>
    );
  }

  return (
    <>
      <form
        onSubmit={handleSubmit(askConfirmation)}
        noValidate
        className="rounded-xl border border-border bg-card p-6 text-card-foreground"
      >
        <FieldGroup>
          <Field data-invalid={!!errors.email}>
            <FieldLabel htmlFor="delete-email">Correo de la cuenta</FieldLabel>
            <Input
              id="delete-email"
              type="email"
              autoComplete="email"
              className="h-10"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? "delete-email-error" : undefined}
              {...register("email")}
            />
            {errors.email && (
              <FieldError id="delete-email-error">{errors.email.message}</FieldError>
            )}
          </Field>

          <Field data-invalid={!!errors.reason}>
            <FieldLabel htmlFor="delete-reason">Motivo (opcional)</FieldLabel>
            <Controller
              control={control}
              name="reason"
              render={({ field }) => (
                <Select
                  name={field.name}
                  value={field.value ?? ""}
                  onValueChange={field.onChange}
                >
                  <SelectTrigger
                    id="delete-reason"
                    ref={field.ref}
                    onBlur={field.onBlur}
                    aria-invalid={!!errors.reason}
                    aria-describedby={errors.reason ? "delete-reason-error" : undefined}
                    className="h-10 w-full"
                  >
                    <SelectValue placeholder="Elige un motivo" />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {DELETE_REASONS.map((reason) => (
                      <SelectItem key={reason} value={reason}>
                        {reason}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.reason && (
              <FieldError id="delete-reason-error">{errors.reason.message}</FieldError>
            )}
          </Field>

          <Field data-invalid={!!errors.details}>
            <FieldLabel htmlFor="delete-details">Comentarios (opcional)</FieldLabel>
            <Textarea
              id="delete-details"
              rows={4}
              aria-invalid={!!errors.details}
              aria-describedby={
                errors.details
                  ? "delete-details-hint delete-details-error"
                  : "delete-details-hint"
              }
              {...register("details")}
            />
            <FieldDescription id="delete-details-hint" className="text-right tabular-nums">
              {detailsLength}/{DELETE_DETAILS_MAX}
            </FieldDescription>
            {errors.details && (
              <FieldError id="delete-details-error">{errors.details.message}</FieldError>
            )}
          </Field>

          <Field orientation="horizontal" data-invalid={!!errors.confirmed}>
            <Controller
              control={control}
              name="confirmed"
              render={({ field }) => (
                <Checkbox
                  id="delete-confirmed"
                  name={field.name}
                  ref={field.ref}
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                  onBlur={field.onBlur}
                  aria-invalid={!!errors.confirmed}
                  aria-describedby={errors.confirmed ? "delete-confirmed-error" : undefined}
                />
              )}
            />
            <FieldContent>
              <FieldLabel htmlFor="delete-confirmed" className="leading-snug">
                Entiendo que la eliminación es permanente y no se puede deshacer
              </FieldLabel>
              {errors.confirmed && (
                <FieldError id="delete-confirmed-error">
                  {errors.confirmed.message}
                </FieldError>
              )}
            </FieldContent>
          </Field>

          <Button
            type="submit"
            variant="destructive"
            disabled={isSending}
            className="h-10 w-full px-4 sm:w-fit"
          >
            {isSending ? "Enviando solicitud…" : "Solicitar eliminación"}
          </Button>
        </FieldGroup>
      </form>

      <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {`¿Eliminar la cuenta asociada a ${pending?.email ?? ""}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción es permanente. Perderás tus favoritos, tu historial,
              tus preferencias y tu sesión en todos los dispositivos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDeletion}>
              Sí, eliminar cuenta
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
