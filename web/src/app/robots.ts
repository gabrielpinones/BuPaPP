import type { MetadataRoute } from "next";
import { adminPath } from "@/config/routes";
import { site } from "@/config/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: `${adminPath}/` },
    sitemap: `${site.url}/sitemap.xml`,
  };
}
