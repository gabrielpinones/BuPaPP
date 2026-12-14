import { Suspense, type ReactNode } from "react";
import { AdminShell, PanelSkeleton } from "@/components/admin/AdminShell";

export default function PanelLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
