import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { LoginForm } from "@/components/admin/LoginForm";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Ingresar" };

function LoginFallback() {
  return (
    <div className="flex flex-col gap-5" aria-hidden="true">
      <Skeleton className="h-14" />
      <Skeleton className="h-14" />
      <Skeleton className="h-9" />
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <Image
          src="/brand/voybus-logo-oscuro.svg"
          alt="VoyBus"
          width={132}
          height={46}
          className="mb-8 h-10 w-auto"
          unoptimized
        />
        <h1 className="text-2xl font-semibold tracking-tight">Ingresar al panel</h1>
        <p className="mt-2 mb-8 text-sm text-muted-foreground">
          Panel interno de VoyBus para el equipo de administración.
        </p>
        <Suspense fallback={<LoginFallback />}>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
