import { describe, expect, it } from "vitest";
import { site } from "./site";

describe("site", () => {
  it("expone una URL absoluta para metadataBase", () => {
    expect(() => new URL(site.url)).not.toThrow();
  });
});
