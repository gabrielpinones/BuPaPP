import type { Metadata } from "next";
import { AdminProviders } from "@/components/admin/AdminProviders";

export const metadata: Metadata = {
  title: { default: "Panel de administración", template: "%s · Admin VoyBus" },
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="dark flex min-h-svh flex-1 bg-background text-foreground">
      <AdminProviders>{children}</AdminProviders>
    </div>
  );
}
