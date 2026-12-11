import { describe, expect, it } from "vitest";
import { pageMetadata } from "./seo";

describe("pageMetadata", () => {
  it("arma canonical, Open Graph y Twitter con el mismo título", () => {
    const meta = pageMetadata({ title: "Soporte", description: "Ayuda", path: "/soporte" });
    expect(meta.title).toBe("Soporte");
    expect(meta.alternates?.canonical).toBe("/soporte");
    expect(meta.openGraph).toMatchObject({ title: "Soporte · VoyBus", url: "/soporte" });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", title: "Soporte · VoyBus" });
  });

  it("respeta un título absoluto", () => {
    const meta = pageMetadata({ title: "VoyBus", description: "x", path: "/", absoluteTitle: true });
    expect(meta.title).toEqual({ absolute: "VoyBus" });
    expect(meta.openGraph).toMatchObject({ title: "VoyBus" });
  });
});
