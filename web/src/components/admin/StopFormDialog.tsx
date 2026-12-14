"use client";

import { useState } from "react";
import { Controller, useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleAlert, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCreateStop, useUpdateStop } from "@/hooks/admin/use-stops";
import { ApiError } from "@/lib/api/client";
import { SECTORS, type AdminStop } from "@/lib/api/schemas";
import { SECTOR_LABEL } from "@/lib/admin/stats-series";
import {
  AUTO_SECTOR,
  EMPTY_STOP_FORM,
  LAT_RANGE,
  LIMITS,
  LNG_RANGE,
  serverFieldOf,
  stopFormSchema,
  stopToFormValues,
  toCreatePayload,
  toPatchPayload,
  type StopFormValues,
} from "@/lib/admin/stop-form";
import { StopImagePreview } from "./StopImagePreview";

type TextFieldName = Exclude<keyof StopFormValues, "sector" | "isActive">;

interface TextFieldProps {
  form: UseFormReturn<StopFormValues>;
  name: TextFieldName;
  label: string;
  hint?: string;
  multiline?: boolean;
  inputMode?: "decimal" | "text" | "url";
  placeholder?: string;
  className?: string;
}

function TextField({
  form,
  name,
  label,
  hint,
  multiline,
  inputMode,
  placeholder,
  className,
}: TextFieldProps) {
  const error = form.formState.errors[name];
  const id = `stop-${name}`;
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(" ");
  const shared = {
    id,
    placeholder,
    "aria-invalid": !!error,
    "aria-describedby": describedBy || undefined,
    ...form.register(name),
  };
  return (
    <Field data-invalid={!!error} className={className}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {multiline ? (
        <Textarea rows={3} {...shared} />
      ) : (
        <Input inputMode={inputMode} autoComplete="off" {...shared} />
      )}
      {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      <FieldError id={`${id}-error`} errors={[error]} />
    </Field>
  );
}

interface StopFormProps {
  stop: AdminStop | null;
  onDone: () => void;
}

function StopForm({ stop, onDone }: StopFormProps) {
  const mode = stop ? "edit" : "create";
  const createStop = useCreateStop();
  const updateStop = useUpdateStop();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<StopFormValues>({
    resolver: zodResolver(stopFormSchema(mode)),
    defaultValues: stop ? stopToFormValues(stop) : EMPTY_STOP_FORM,
    mode: "onTouched",
  });
  const { errors, isSubmitting } = form.formState;

  function applyServerError(error: unknown) {
    if (!(error instanceof ApiError)) {
      setFormError("No se pudo guardar el paradero.");
      return;
    }
    const unmatched: string[] = [];
    for (const issue of error.fieldIssues) {
      const field = serverFieldOf(issue.path);
      if (field) form.setError(field, { type: "server", message: issue.message });
      else unmatched.push(issue.message);
    }
    if (error.code === "CONFLICT" && mode === "create") {
      form.setError("code", { type: "server", message: error.message });
      return;
    }
    if (error.fieldIssues.length === 0 || unmatched.length > 0) {
      setFormError([error.message, ...unmatched].join(". "));
    }
  }

  async function submit(values: StopFormValues) {
    setFormError(null);
    try {
      if (stop) {
        const patch = toPatchPayload(stop, values);
        if (Object.keys(patch).length === 0) {
          toast.info("No hay cambios que guardar");
          onDone();
          return;
        }
        await updateStop.mutateAsync({ id: stop.id, patch });
      } else {
        await createStop.mutateAsync(toCreatePayload(values));
      }
      onDone();
    } catch (error) {
      applyServerError(error);
    }
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(submit)} className="flex min-h-0 flex-1 flex-col">
      <div className="-mx-4 flex-1 overflow-y-auto px-4 pb-4">
        {formError && (
          <Alert variant="destructive" className="mb-4">
            <CircleAlert aria-hidden="true" />
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {mode === "create" ? (
            <TextField
              form={form}
              name="code"
              label="Código"
              hint={`Hasta ${LIMITS.code} caracteres, por ejemplo P40.`}
            />
          ) : (
            <Field>
              <FieldLabel htmlFor="stop-code-readonly">Código</FieldLabel>
              <Input id="stop-code-readonly" value={stop?.code ?? ""} readOnly disabled />
              <FieldDescription>El código no se puede cambiar.</FieldDescription>
            </Field>
          )}
          <TextField form={form} name="name" label="Nombre" />
          <Field data-invalid={!!errors.sector}>
            <FieldLabel htmlFor="stop-sector">Sector</FieldLabel>
            <Controller
              control={form.control}
              name="sector"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="stop-sector" className="w-full" onBlur={field.onBlur}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {mode === "create" && (
                      <SelectItem value={AUTO_SECTOR}>Según la latitud</SelectItem>
                    )}
                    {SECTORS.map((sector) => (
                      <SelectItem key={sector} value={sector}>
                        {SECTOR_LABEL[sector]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <FieldError errors={[errors.sector]} />
          </Field>
          <div className="hidden sm:block" />
          <TextField
            form={form}
            name="latitude"
            label="Latitud"
            inputMode="decimal"
            hint={`Entre ${LAT_RANGE.min} y ${LAT_RANGE.max}, por ejemplo -23.6509.`}
          />
          <TextField
            form={form}
            name="longitude"
            label="Longitud"
            inputMode="decimal"
            hint={`Entre ${LNG_RANGE.min} y ${LNG_RANGE.max}, por ejemplo -70.3975.`}
          />
          <TextField form={form} name="address" label="Dirección" className="sm:col-span-2" />
          <TextField
            form={form}
            name="landmark"
            label="Referencia"
            placeholder="Frente al hospital"
            className="sm:col-span-2"
          />
          <TextField
            form={form}
            name="description"
            label="Descripción"
            multiline
            className="sm:col-span-2"
          />
          <TextField
            form={form}
            name="amenities"
            label="Equipamiento"
            placeholder="techo, banca, iluminación"
            hint={`Separa cada elemento con coma. Máximo ${LIMITS.amenities}.`}
            className="sm:col-span-2"
          />
          <TextField
            form={form}
            name="accessibility"
            label="Accesibilidad"
            multiline
            className="sm:col-span-2"
          />
          <TextField
            form={form}
            name="imageUrl"
            label="URL de imagen"
            inputMode="url"
            placeholder="https://"
            className="sm:col-span-2"
          />
          <StopImagePreview control={form.control} className="sm:col-span-2" />
          {mode === "edit" && (
            <Controller
              control={form.control}
              name="isActive"
              render={({ field }) => (
                <Field orientation="horizontal" className="sm:col-span-2">
                  <Checkbox
                    id="stop-active"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                  <FieldLabel htmlFor="stop-active">Paradero activo (visible en la app)</FieldLabel>
                </Field>
              )}
            />
          )}
        </div>
      </div>
      <DialogFooter className="mt-0">
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={isSubmitting}>
            Cancelar
          </Button>
        </DialogClose>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden="true" />}
          {isSubmitting ? "Guardando…" : mode === "create" ? "Crear paradero" : "Guardar cambios"}
        </Button>
      </DialogFooter>
    </form>
  );
}

interface StopFormDialogProps {
  open: boolean;
  stop: AdminStop | null;
  onOpenChange: (open: boolean) => void;
}

export function StopFormDialog({ open, stop, onOpenChange }: StopFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="flex max-h-[92svh] flex-col sm:max-w-2xl">
        <DialogHeader className="pr-10">
          <DialogTitle className="text-lg">
            {stop ? `Editar paradero ${stop.code}` : "Nuevo paradero"}
          </DialogTitle>
          <DialogDescription>
            {stop
              ? "Los campos vacíos se borran de la ficha al guardar."
              : "Código, nombre y coordenadas son obligatorios; el resto completa la ficha."}
          </DialogDescription>
        </DialogHeader>
        <DialogClose asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute top-3 right-3"
            aria-label="Cerrar"
          >
            <X aria-hidden="true" />
          </Button>
        </DialogClose>
        {open && (
          <StopForm key={stop?.id ?? "nuevo"} stop={stop} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}
