import type { Metadata } from "next";
import { Suspense } from "react";
import { StopsView } from "@/components/admin/StopsView";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Paraderos" };

function StopsFallback() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <Skeleton className="h-14" />
      <Skeleton className="h-96 rounded-xl" />
    </div>
  );
}

export default function AdminStopsPage() {
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Paraderos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Catálogo de paraderos de Antofagasta: alta, edición, estado y eliminación.
        </p>
      </div>
      <Suspense fallback={<StopsFallback />}>
        <StopsView />
      </Suspense>
    </>
  );
}
