"use client";

import { useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Field,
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
import { cn } from "@/lib/utils";
import {
  SUPPORT_DESCRIPTION_MAX,
  SUPPORT_DESCRIPTION_MIN,
  SUPPORT_SUBJECTS,
  supportSchema,
  type SupportInput,
} from "@/lib/forms/support";

const SIMULATED_DELAY_MS = 800;

function newCaseNumber() {
  return `VB-${crypto.randomUUID().replaceAll("-", "").slice(0, 6).toUpperCase()}`;
}

export function SupportForm() {
  const [caseNumber, setCaseNumber] = useState<string | null>(null);
  const confirmationRef = useRef<HTMLHeadingElement>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SupportInput>({
    resolver: zodResolver(supportSchema),
    defaultValues: { name: "", email: "", subject: undefined, description: "" },
  });

  useEffect(() => {
    if (caseNumber) confirmationRef.current?.focus();
  }, [caseNumber]);

  const descriptionLength = useWatch({ control, name: "description" })?.length ?? 0;
  const descriptionOutOfRange =
    descriptionLength > SUPPORT_DESCRIPTION_MAX ||
    (descriptionLength > 0 && descriptionLength < SUPPORT_DESCRIPTION_MIN);

  async function onSubmit() {
    await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));
    setCaseNumber(newCaseNumber());
  }

  if (caseNumber) {
    return (
      <div
        role="status"
        className="rounded-xl border border-border bg-card p-6 text-card-foreground"
      >
        <CircleCheck aria-hidden className="size-6 text-success" />
        <h3
          ref={confirmationRef}
          tabIndex={-1}
          className="mt-3 text-lg font-semibold outline-none"
        >
          Recibimos tu consulta
        </h3>
        <p className="mt-2 text-sm leading-6">
          Tu número de caso es{" "}
          <strong className="font-mono text-base">{caseNumber}</strong>. Guárdalo
          para dar seguimiento. Te responderemos al correo que indicaste.
        </p>
        <Button
          type="button"
          variant="outline"
          className="mt-5"
          onClick={() => {
            reset();
            setCaseNumber(null);
          }}
        >
          Enviar otra consulta
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="rounded-xl border border-border bg-card p-6 text-card-foreground"
    >
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="support-name">Nombre</FieldLabel>
          <Input
            id="support-name"
            autoComplete="name"
            className="h-10"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "support-name-error" : undefined}
            {...register("name")}
          />
          {errors.name && (
            <FieldError id="support-name-error">{errors.name.message}</FieldError>
          )}
        </Field>

        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="support-email">Correo electrónico</FieldLabel>
          <Input
            id="support-email"
            type="email"
            autoComplete="email"
            className="h-10"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "support-email-error" : undefined}
            {...register("email")}
          />
          {errors.email && (
            <FieldError id="support-email-error">{errors.email.message}</FieldError>
          )}
        </Field>

        <Field data-invalid={!!errors.subject}>
          <FieldLabel htmlFor="support-subject">Asunto</FieldLabel>
          <Controller
            control={control}
            name="subject"
            render={({ field }) => (
              <Select
                name={field.name}
                value={field.value ?? ""}
                onValueChange={field.onChange}
              >
                <SelectTrigger
                  id="support-subject"
                  ref={field.ref}
                  onBlur={field.onBlur}
                  aria-invalid={!!errors.subject}
                  aria-describedby={errors.subject ? "support-subject-error" : undefined}
                  className="h-10 w-full"
                >
                  <SelectValue placeholder="Elige un asunto" />
                </SelectTrigger>
                <SelectContent position="popper">
                  {SUPPORT_SUBJECTS.map((subject) => (
                    <SelectItem key={subject} value={subject}>
                      {subject}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          {errors.subject && (
            <FieldError id="support-subject-error">{errors.subject.message}</FieldError>
          )}
        </Field>

        <Field data-invalid={!!errors.description}>
          <FieldLabel htmlFor="support-description">Descripción</FieldLabel>
          <Textarea
            id="support-description"
            rows={6}
            aria-invalid={!!errors.description}
            aria-describedby={
              errors.description
                ? "support-description-hint support-description-error"
                : "support-description-hint"
            }
            {...register("description")}
          />
          <FieldDescription
            id="support-description-hint"
            className="flex justify-between gap-4"
          >
            <span>Entre 20 y 1000 caracteres.</span>
            <span
              className={cn(
                "tabular-nums",
                descriptionOutOfRange && "font-medium text-destructive",
              )}
            >
              {descriptionLength}/{SUPPORT_DESCRIPTION_MAX}
            </span>
          </FieldDescription>
          {errors.description && (
            <FieldError id="support-description-error">
              {errors.description.message}
            </FieldError>
          )}
        </Field>

        <Button type="submit" disabled={isSubmitting} className="h-10 w-full px-4 sm:w-fit">
          {isSubmitting ? "Enviando…" : "Enviar consulta"}
        </Button>
      </FieldGroup>
    </form>
  );
}
