import Image from "next/image";

import { cn } from "@/lib/utils";

type PhoneFrameProps = {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  eager?: boolean;
};

// Marco de teléfono hecho con CSS para las capturas reales (780 × 1688).
export function PhoneFrame({ src, alt, className, sizes = "260px", eager = false }: PhoneFrameProps) {
  return (
    <div
      className={cn(
        "relative rounded-[2.6rem] bg-primary px-2.5 pt-7 pb-2.5 shadow-[0_30px_60px_-30px_rgb(38_52_59/0.55)] ring-1 ring-black/5",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="absolute top-2.5 left-1/2 h-2 w-16 -translate-x-1/2 rounded-full bg-[#33454e]"
      />
      <div className="relative aspect-[390/844] overflow-hidden rounded-t-[1.1rem] rounded-b-[2.1rem] bg-secondary">
        <Image
          src={src}
          alt={alt}
          width={390}
          height={844}
          sizes={sizes}
          loading={eager ? "eager" : "lazy"}
          className="h-full w-full object-cover"
        />
      </div>
    </div>
  );
}
