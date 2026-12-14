import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "VoyBus: buses de Antofagasta en tiempo real";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const symbol = await readFile(join(process.cwd(), "public/brand/voybus-simbolo.svg"), "base64");
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: 64,
          padding: "0 96px",
          background: "#26343B",
          color: "#F5F7F8",
        }}
      >
        <div
          style={{
            display: "flex",
            width: 260,
            height: 260,
            borderRadius: 56,
            background: "#F5F7F8",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <img src={`data:image/svg+xml;base64,${symbol}`} width={200} height={200} alt="" />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 96, fontWeight: 700, letterSpacing: -2 }}>VoyBus</div>
          <div style={{ fontSize: 40, color: "#DCE9EC", maxWidth: 680 }}>
            Buses de Antofagasta en tiempo real. Pide tu parada desde el teléfono.
          </div>
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              marginTop: 12,
              padding: "8px 20px",
              borderRadius: 999,
              background: "#F2B33D",
              color: "#26343B",
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            Próximamente en Android y iOS
          </div>
        </div>
      </div>
    ),
    size,
  );
}
