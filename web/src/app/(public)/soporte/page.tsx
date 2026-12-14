import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { Clock, Mail, MessageSquareReply } from "lucide-react";

import { SupportForm } from "@/components/forms/SupportForm";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { site } from "@/config/site";

export const metadata = pageMetadata({
  title: "Soporte",
  description:
    "Resuelve dudas de VoyBus: acceso a tu cuenta, códigos de verificación, buses en el mapa, solicitud de parada y QR. También puedes escribirnos.",
  path: "/soporte",
});

const contact = [
  {
    icon: Mail,
    label: "Correo",
    value: (
      <a
        href={`mailto:${site.contactEmail}`}
        className="font-medium underline underline-offset-4 hover:text-route"
      >
        {site.contactEmail}
      </a>
    ),
  },
  {
    icon: Clock,
    label: "Horario de atención",
    value: "Lunes a viernes, de 9:00 a 18:00 (hora de Chile)",
  },
  {
    icon: MessageSquareReply,
    label: "Tiempo de respuesta",
    value: "Hasta 2 días hábiles",
  },
];

const faqs = [
  {
    id: "login",
    question: "No puedo iniciar sesión",
    answer: (
      <>
        <p>
          Revisa que el correo y la contraseña estén bien escritos. La
          contraseña tiene entre 8 y 15 caracteres y distingue mayúsculas de
          minúsculas. Si te registraste con Google, entra con el botón de Google
          y la misma cuenta.
        </p>
        <p>
          Tras 5 intentos fallidos, la cuenta se bloquea 15 minutos: espera y
          vuelve a intentar. Si olvidaste la contraseña, pide el enlace de
          recuperación; llega a tu correo, vale 30 minutos y se usa una sola
          vez. La cuenta también debe estar verificada.
        </p>
      </>
    ),
  },
  {
    id: "codigo",
    question: "No me llega el código de verificación",
    answer: (
      <>
        <p>
          Revisa la carpeta de spam o correo no deseado. El código tiene 6
          dígitos y vence a los 15 minutos. Puedes pedir uno nuevo pasados 60
          segundos, y tienes 5 intentos para escribirlo bien.
        </p>
        <p>
          Si no verificas la cuenta en 48 horas, se elimina y tendrás que
          registrarte de nuevo. Si el correo sigue sin llegar, escríbenos desde
          el formulario.
        </p>
      </>
    ),
  },
  {
    id: "bus-no-aparece",
    question: "El bus no aparece en el mapa",
    answer: (
      <>
        <p>
          El mapa solo muestra buses con un viaje en curso. Si el bus aún no
          salió, o ya terminó su recorrido, no se ve. Un bus que lleva más de 10
          minutos sin enviar su ubicación también se oculta.
        </p>
        <p>
          Revisa tu conexión a internet y que la línea esté activa. Si la
          posición se ve atrasada, es porque el GPS del bus no ha enviado datos
          recientes: es una estimación.
        </p>
      </>
    ),
  },
  {
    id: "pedir-parada",
    question: "¿Cómo pido la parada?",
    answer: (
      <>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Sube al bus y vincúlate escaneando el QR o ingresando el código manual.</li>
          <li>Elige en la app el paradero donde quieres bajar.</li>
          <li>Confirma la solicitud. Verás su estado: enviada, próxima o cerrada.</li>
        </ol>
        <p>
          Puedes cancelarla solo mientras figura como «enviada». La solicitud
          avisa al conductor, pero no la garantiza: usa también el timbre.
        </p>
      </>
    ),
  },
  {
    id: "qr",
    question: "El QR no se lee",
    answer: (
      <>
        <p>
          Revisa que VoyBus tenga permiso de cámara en los ajustes del teléfono,
          limpia el lente y acércate al código con buena luz, sin reflejos.
        </p>
        <p>
          Si sigue sin leerse, ingresa el código manual del bus. El bus debe
          tener un viaje en curso. Después de muchos códigos incorrectos, el
          acceso se bloquea unos 15 minutos.
        </p>
      </>
    ),
  },
  {
    id: "cuenta-seguridad",
    question: "¿Cómo cambio mi contraseña o activo la verificación en dos pasos?",
    answer: (
      <>
        <p>
          Desde tu perfil en la app puedes cambiar la contraseña: te pedirá la
          actual y una nueva con mayúscula, minúscula, número y símbolo.
        </p>
        <p>
          Para la verificación en dos pasos necesitas una app de autenticación
          (como Google Authenticator). La app te muestra un código para
          registrar la cuenta y debes confirmarlo con un código de 6 dígitos.
          Para desactivarla, también se pide un código vigente.
        </p>
      </>
    ),
  },
  {
    id: "eliminar",
    question: "¿Cómo elimino mi cuenta?",
    answer: (
      <p>
        En la app, entra a Perfil → Seguridad → Eliminar cuenta; se borra en
        el momento. Si no puedes entrar, pídelo en la página{" "}
        <Link href="/eliminar-cuenta">Eliminar cuenta</Link>, donde se explica
        qué datos se borran y cuáles se conservan.
      </p>
    ),
  },
];

export default function SoportePage() {
  return (
    <main id="contenido" className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          Soporte
        </h1>
        <p className="mt-4 max-w-[65ch] text-lg leading-7 text-muted-foreground">
          Si algo no funciona en VoyBus, revisa primero las preguntas
          frecuentes. Si no encuentras la respuesta, escríbenos.
        </p>
      </header>

      <section aria-labelledby="contacto-titulo" className="mt-10">
        <h2 id="contacto-titulo" className="text-xl font-semibold tracking-tight">
          Contacto
        </h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          {contact.map(({ icon: Icon, label, value }) => (
            <div
              key={label}
              className="rounded-xl border border-border bg-card p-4 text-card-foreground"
            >
              <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                <Icon aria-hidden className="size-4 text-route" />
                {label}
              </dt>
              <dd className="mt-2 text-sm leading-6">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="faq-titulo" className="mt-12">
        <h2 id="faq-titulo" className="text-xl font-semibold tracking-tight">
          Preguntas frecuentes
        </h2>
        <Accordion type="single" collapsible className="mt-4 border-y border-border">
          {faqs.map((faq) => (
            <AccordionItem key={faq.id} value={faq.id}>
              <AccordionTrigger className="py-4 text-base">
                {faq.question}
              </AccordionTrigger>
              <AccordionContent className="leading-6 [&_ol]:mb-4 [&_a]:font-medium [&_a]:text-primary">
                {faq.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      <section aria-labelledby="formulario-titulo" className="mt-12">
        <h2 id="formulario-titulo" className="text-xl font-semibold tracking-tight">
          Escríbenos
        </h2>
        <p className="mt-2 max-w-[65ch] text-sm leading-6 text-muted-foreground">
          Cuéntanos qué pasó y en qué pantalla. No incluyas tu contraseña ni
          códigos de verificación.
        </p>
        <div className="mt-4">
          <SupportForm />
        </div>
      </section>
    </main>
  );
}
