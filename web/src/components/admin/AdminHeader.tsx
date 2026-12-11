"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { currentSection } from "./nav";

interface AdminHeaderProps {
  userName: string;
  onSignOut: () => void;
}

export function AdminHeader({ userName, onSignOut }: AdminHeaderProps) {
  const section = currentSection(usePathname());

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-5">
      <SidebarTrigger aria-label="Mostrar u ocultar el menú lateral" className="size-9" />
      <Separator
        orientation="vertical"
        className="mx-1 data-vertical:h-5 data-vertical:self-center"
      />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList>
          <BreadcrumbItem className="hidden sm:inline-flex">
            <BreadcrumbLink asChild>
              <Link href="/admin">Panel</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator className="hidden sm:block" />
          <BreadcrumbItem>
            <BreadcrumbPage>{section.label}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <span
        className="hidden max-w-48 truncate text-sm text-muted-foreground md:inline"
        title={userName}
      >
        {userName}
      </span>
      <Button variant="outline" size="lg" onClick={onSignOut}>
        <LogOut aria-hidden="true" />
        <span className="hidden sm:inline">Cerrar sesión</span>
        <span className="sr-only sm:hidden">Cerrar sesión</span>
      </Button>
    </header>
  );
}
