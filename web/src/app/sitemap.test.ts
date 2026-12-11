import { describe, expect, it } from "vitest";
import robots from "./robots";
import sitemap from "./sitemap";

describe("sitemap y robots", () => {
  it("lista solo rutas públicas con URL absoluta", () => {
    const urls = sitemap().map((entry) => new URL(entry.url).pathname);
    expect(urls).toEqual(["/", "/soporte", "/eliminar-cuenta", "/privacidad", "/terminos"]);
    expect(urls.some((path) => path.startsWith("/admin"))).toBe(false);
  });

  it("bloquea el panel admin y apunta al sitemap", () => {
    const result = robots();
    expect(result.rules).toMatchObject({ disallow: "/admin/" });
    expect(result.sitemap).toMatch(/\/sitemap\.xml$/);
  });
});
