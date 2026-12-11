export const site = {
  name: "VoyBus",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3001",
  description:
    "VoyBus muestra en el mapa los buses de Antofagasta en tiempo real, te avisa cuando se acerca tu paradero y te deja pedir la parada desde el teléfono.",
  contactEmail: "soporte@voybus.cl",
  locale: "es_CL",
} as const;
