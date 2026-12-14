export type FaqItem = {
  id: string;
  question: string;
  answer: string;
  link?: { href: string; label: string; lead: string };
};

export const faq: FaqItem[] = [
  {
    id: "gratis",
    question: "¿VoyBus es gratis?",
    answer: "Sí. La app no tiene cobros, compras dentro de la app ni suscripciones.",
  },
  {
    id: "cuenta",
    question: "¿Necesito crear una cuenta?",
    answer:
      "No. En modo invitado ves el mapa, buscas líneas y paraderos y te vinculas a un bus. Con una cuenta además guardas favoritos, revisas tu historial de viajes y recibes avisos. Puedes proteger tu cuenta con verificación en dos pasos.",
  },
  {
    id: "parada",
    question: "¿Cómo pido la parada?",
    answer:
      "Al subir, escanea el QR del bus o escribe el código impreso bajo el QR. Luego elige el paradero donde bajas y toca «Solicitar parada». El conductor recibe la solicitud y la app te avisa cuando tu parada es la próxima. Si el bus ya está a menos de 150 metros del paradero, usa el timbre.",
  },
  {
    id: "exactitud",
    question: "¿Qué tan exacta es la ubicación de los buses?",
    answer:
      "El teléfono del conductor envía la posición del bus cada 5 segundos, y el sistema descarta las lecturas con un margen de error mayor a 50 metros. Si un bus deja de enviar señal, la app te dice hace cuánto llegó su última posición.",
  },
  {
    id: "datos",
    question: "¿Qué datos guardan?",
    answer:
      "Si usas una cuenta, guardamos los datos de tu perfil, tus favoritos, tu historial de viajes y tus solicitudes de parada. En modo invitado no te pedimos datos personales.",
    link: {
      lead: "El detalle está en la",
      href: "/privacidad",
      label: "política de privacidad",
    },
  },
  {
    id: "eliminar",
    question: "¿Cómo elimino mi cuenta?",
    answer:
      "En la app, entra a Perfil → Seguridad → Eliminar cuenta. Se borra en el momento junto con tus datos.",
    link: {
      lead: "Si no puedes entrar a la app, pídelo en la página",
      href: "/eliminar-cuenta",
      label: "Eliminar cuenta",
    },
  },
  {
    id: "ciudades",
    question: "¿En qué ciudades funciona?",
    answer:
      "Por ahora solo en Antofagasta. La red de líneas y paraderos que ves en el mapa es la de esta ciudad.",
  },
];
