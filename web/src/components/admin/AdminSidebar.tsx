"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ExternalLink } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { ADMIN_SECTIONS, isSectionActive } from "./nav";

export function AdminSidebar() {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar>
      <SidebarHeader className="px-4 pt-5 pb-3">
        <Link
          href="/admin"
          onClick={closeOnMobile}
          className="flex items-center gap-3 rounded-md focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
        >
          <Image
            src="/brand/voybus-logo-oscuro.svg"
            alt="VoyBus"
            width={104}
            height={36}
            className="h-8 w-auto"
            unoptimized
          />
          <span className="rounded-sm bg-signal px-1.5 py-0.5 text-[0.7rem] font-bold tracking-wider text-signal-foreground uppercase">
            Admin
          </span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Secciones del panel">
          <SidebarGroup>
            <SidebarGroupLabel>Gestión</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {ADMIN_SECTIONS.map((section) => {
                  const active = isSectionActive(pathname, section.href);
                  return (
                    <SidebarMenuItem key={section.href}>
                      <SidebarMenuButton asChild isActive={active} size="lg" className="h-10">
                        <Link
                          href={section.href}
                          aria-current={active ? "page" : undefined}
                          onClick={closeOnMobile}
                          className="relative data-[active=true]:before:absolute data-[active=true]:before:inset-y-2 data-[active=true]:before:left-0 data-[active=true]:before:w-0.5 data-[active=true]:before:rounded-full data-[active=true]:before:bg-signal"
                        >
                          <section.icon aria-hidden="true" />
                          <span>{section.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarFooter className="p-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <Link href="/" target="_blank" rel="noopener">
                <ExternalLink aria-hidden="true" />
                <span>Ver sitio público</span>
                <span className="sr-only">(se abre en otra pestaña)</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
