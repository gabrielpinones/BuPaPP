import type { MetadataRoute } from "next";
import { publicRoutes } from "@/config/routes";
import { site } from "@/config/site";

const LAST_UPDATE = new Date("2026-12-11");

export default function sitemap(): MetadataRoute.Sitemap {
  return publicRoutes.map((route) => ({
    url: new URL(route.path, site.url).toString(),
    lastModified: LAST_UPDATE,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
