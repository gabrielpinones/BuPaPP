import { LayoutDashboard, MapPin, type LucideIcon } from "lucide-react";

export interface AdminSection {
  href: "/admin" | "/admin/paraderos";
  label: string;
  icon: LucideIcon;
}

export const ADMIN_SECTIONS: readonly AdminSection[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/paraderos", label: "Paraderos", icon: MapPin },
];

export function isSectionActive(pathname: string, href: AdminSection["href"]): boolean {
  if (href === "/admin") return pathname === "/admin" || pathname === "/admin/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function currentSection(pathname: string): AdminSection {
  return (
    ADMIN_SECTIONS.find((section) => isSectionActive(pathname, section.href)) ?? ADMIN_SECTIONS[0]!
  );
}
