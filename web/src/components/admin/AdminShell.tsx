"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, setUnauthorizedHandler } from "@/lib/api/client";
import { clearSession, useSession } from "@/lib/auth/session";
import { AdminHeader } from "./AdminHeader";
import { AdminSidebar } from "./AdminSidebar";

const LOGIN_PATH = "/admin/ingresar";

export function PanelSkeleton() {
  return (
    <div className="flex min-h-svh w-full" aria-busy="true" aria-label="Cargando el panel">
      <div className="hidden w-64 shrink-0 bg-sidebar md:block" />
      <div className="flex flex-1 flex-col">
        <div className="h-14 border-b" />
        <div className="flex flex-col gap-4 p-5">
          <Skeleton className="h-8 w-48" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-72" />
        </div>
      </div>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const redirectTo = useRef(LOGIN_PATH);

  useEffect(() => {
    if (session === null) {
      queryClient.clear();
      router.replace(redirectTo.current);
    }
  }, [session, router, queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      redirectTo.current = `${LOGIN_PATH}?motivo=sesion-vencida`;
      clearSession();
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  if (!session) return <PanelSkeleton />;

  function signOut() {
    void apiFetch("/auth/logout", { method: "POST", schema: z.unknown() }).catch(() => undefined);
    redirectTo.current = LOGIN_PATH;
    clearSession();
  }

  return (
    <SidebarProvider>
      <AdminSidebar />
      <SidebarInset id="contenido">
        <AdminHeader userName={session.user.name} onSignOut={signOut} />
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
