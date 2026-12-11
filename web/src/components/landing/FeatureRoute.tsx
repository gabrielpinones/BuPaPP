"use client";

import {
  BellIcon,
  BellRingIcon,
  MapPinnedIcon,
  QrCodeIcon,
  SearchIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import { useRef } from "react";

import { ScrollRoutePath } from "@/components/skiper/skiper19";

type Feature = { icon: LucideIcon; title: string; body: string };

const features: Feature[] = [
  {
    icon: MapPinnedIcon,
    title: "Buses en vivo en el mapa",
    body: "Cada bus en servicio aparece sobre su línea. El teléfono del conductor manda su posición cada 5 segundos, así sabes si te conviene salir ya o esperar.",
  },
  {
    icon: SearchIcon,
    title: "Líneas y paraderos a mano",
    body: "Busca un paradero o una línea, revisa sus horarios y guarda tus favoritos para abrirlos con un toque.",
  },
  {
    icon: QrCodeIcon,
    title: "Escanea el QR al subir",
    body: "El QR del bus te vincula a ese viaje. Si la cámara no abre, escribe el código impreso bajo el QR.",
  },
  {
    icon: BellRingIcon,
    title: "Pide la parada desde el asiento",
    body: "Eliges dónde bajas y envías la solicitud. El conductor la recibe en su pantalla y tú no tienes que estar pendiente del timbre.",
  },
  {
    icon: BellIcon,
    title: "Avisos e historial",
    body: "Recibe notificaciones push cuando hay incidencias en una línea y revisa tus viajes anteriores, con el paradero que pediste.",
  },
  {
    icon: UserRoundIcon,
    title: "Úsala sin cuenta",
    body: "Como invitado ves el mapa y te vinculas a un bus. Si creas una cuenta, puedes protegerla con verificación en dos pasos.",
  },
];

export function FeatureRoute() {
  const listRef = useRef<HTMLUListElement>(null);

  return (
    <div className="relative">
      <ScrollRoutePath
        target={listRef}
        d="M12 0 V1000"
        viewBox="0 0 24 1000"
        strokeWidth={6}
        className="absolute top-6 bottom-6 left-[18px] w-3 text-route"
      />
      <ul ref={listRef} className="relative flex flex-col gap-11">
        {features.map(({ icon: Icon, title, body }) => (
          <li key={title} className="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-5">
            <span className="flex size-12 items-center justify-center rounded-full border-[3px] border-primary bg-background text-primary">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <div className="pt-1.5">
              <h3 className="text-xl font-bold leading-tight">{title}</h3>
              <p className="mt-2 max-w-[56ch] text-base leading-relaxed text-muted-foreground">{body}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
