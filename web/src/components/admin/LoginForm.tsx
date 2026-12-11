"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CircleAlert, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError, apiFetch } from "@/lib/api/client";
import { loginResponseSchema, loginSuccessSchema, type LoginSuccess } from "@/lib/api/schemas";
import { saveSession, useSession } from "@/lib/auth/session";

const credentialsSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "Ingresa tu correo.")
    .pipe(z.email("Escribe un correo válido, por ejemplo nombre@voybus.cl.")),
  password: z.string().min(1, "Ingresa tu contraseña."),
});
type Credentials = z.infer<typeof credentialsSchema>;

const codeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "El código tiene 6 dígitos."),
});
type CodeInput = z.infer<typeof codeSchema>;

export const NO_ACCESS_MESSAGE = "Esta cuenta no tiene acceso al panel";

function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "No se pudo iniciar sesión";
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const session = useSession();
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const expired = searchParams.get("motivo") === "sesion-vencida";

  const credentials = useForm<Credentials>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { identifier: "", password: "" },
  });
  const twoFactor = useForm<CodeInput>({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: "" },
  });

  useEffect(() => {
    if (session) router.replace("/admin");
  }, [session, router]);

  function finish(result: LoginSuccess) {
    if (result.user.role !== "ADMIN") {
      setPendingToken(null);
      setFormError(NO_ACCESS_MESSAGE);
      return;
    }
    saveSession({ token: result.token, expiresAt: result.expiresAt, user: result.user });
    router.replace("/admin");
  }

  async function submitCredentials(values: Credentials) {
    setFormError(null);
    try {
      const result = await apiFetch("/auth/login", {
        method: "POST",
        body: values,
        schema: loginResponseSchema,
        auth: false,
      });
      if ("twoFactorRequired" in result) {
        setPendingToken(result.pendingToken);
        return;
      }
      finish(result);
    } catch (error) {
      setFormError(loginErrorMessage(error));
    }
  }

  async function submitCode(values: CodeInput) {
    if (!pendingToken) return;
    setFormError(null);
    try {
      const result = await apiFetch("/auth/2fa", {
        method: "POST",
        body: { pendingToken, code: values.code },
        schema: loginSuccessSchema,
        auth: false,
      });
      finish(result);
    } catch (error) {
      setFormError(loginErrorMessage(error));
    }
  }

  const errorBanner = (formError || expired) && (
    <Alert variant={formError ? "destructive" : "default"}>
      <CircleAlert aria-hidden="true" />
      <AlertDescription>{formError ?? "Tu sesión venció. Vuelve a ingresar."}</AlertDescription>
    </Alert>
  );

  if (pendingToken) {
    const { errors, isSubmitting } = twoFactor.formState;
    return (
      <form
        noValidate
        onSubmit={twoFactor.handleSubmit(submitCode)}
        className="flex flex-col gap-5"
      >
        {errorBanner}
        <FieldGroup>
          <Field data-invalid={!!errors.code}>
            <FieldLabel htmlFor="code">Código de verificación</FieldLabel>
            <Input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              aria-invalid={!!errors.code}
              {...twoFactor.register("code")}
            />
            <FieldDescription>Escribe los 6 dígitos de tu app de autenticación.</FieldDescription>
            <FieldError errors={[errors.code]} />
          </Field>
        </FieldGroup>
        <Button type="submit" size="lg" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden="true" />}
          Verificar
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setPendingToken(null);
            setFormError(null);
            twoFactor.reset();
          }}
        >
          Volver
        </Button>
      </form>
    );
  }

  const { errors, isSubmitting } = credentials.formState;
  return (
    <form
      noValidate
      onSubmit={credentials.handleSubmit(submitCredentials)}
      className="flex flex-col gap-5"
    >
      {errorBanner}
      <FieldGroup>
        <Field data-invalid={!!errors.identifier}>
          <FieldLabel htmlFor="identifier">Correo</FieldLabel>
          <Input
            id="identifier"
            type="email"
            autoComplete="username"
            aria-invalid={!!errors.identifier}
            {...credentials.register("identifier")}
          />
          <FieldError errors={[errors.identifier]} />
        </Field>
        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="password">Contraseña</FieldLabel>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            {...credentials.register("password")}
          />
          <FieldError errors={[errors.password]} />
        </Field>
      </FieldGroup>
      <Button type="submit" size="lg" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" aria-hidden="true" />}
        {isSubmitting ? "Ingresando…" : "Ingresar"}
      </Button>
    </form>
  );
}
