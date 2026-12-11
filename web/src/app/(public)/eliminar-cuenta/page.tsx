import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";

import { DeleteAccountForm } from "@/components/forms/DeleteAccountForm";
import { proseClass } from "@/components/legal/LegalDocument";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { site } from "@/config/site";
import { cn } from "@/lib/utils";

export const metadata = pageMetadata({
  title: "Eliminar cuenta",
  description:
    "Pide la eliminación de tu cuenta de VoyBus: cómo funciona el proceso, qué datos se borran, cuáles se conservan y por qué, y en qué plazo se procesa.",
  path: "/eliminar-cuenta",
});

const h2 = "text-xl font-semibold tracking-tight";

export default function EliminarCuentaPage() {
  return (
    <main id="contenido" className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto w-full max-w-[70ch]">
        <header className="border-b border-border pb-8">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Eliminar tu cuenta de VoyBus
          </h1>
          <p className="mt-4 text-lg leading-7 text-muted-foreground">
            Puedes eliminar tu cuenta desde la app o pedirlo aquí. Antes de
            hacerlo, revisa qué se elimina y qué se conserva.
          </p>
        </header>

        <div className="mt-10 space-y-10">
          <section aria-labelledby="app-titulo">
            <h2 id="app-titulo" className={h2}>La aplicación</h2>
            <div className={cn("mt-3", proseClass)}>
              <p>
                <strong>VoyBus</strong> es una app móvil de transporte público
                para Antofagasta, Chile. La desarrolla y opera el equipo del
                proyecto del curso Desarrollo de Soluciones Móviles de la
                Universidad Católica del Norte (UCN). Esta página corresponde a
                la cuenta de esa aplicación.
              </p>
              <p>
                Si usas VoyBus como invitado, no tienes cuenta que eliminar: tu
                sesión caduca sola a las 24 horas sin actividad y sus registros
                se borran 30 días después.
              </p>
            </div>
          </section>

          <section aria-labelledby="desde-app-titulo">
            <h2 id="desde-app-titulo" className={h2}>Desde la app</h2>
            <div className={cn("mt-3", proseClass)}>
              <p>
                Entra a tu cuenta y ve a{" "}
                <strong>Perfil → Seguridad → Eliminar cuenta</strong>. Te
                pedimos tu contraseña, o que confirmes con Google si entras así,
                y el código de verificación en dos pasos si lo tienes activado.
                La cuenta se elimina en el momento.
              </p>
            </div>
          </section>

          <section aria-labelledby="procedimiento-titulo">
            <h2 id="procedimiento-titulo" className={h2}>Si no puedes entrar a la app</h2>
            <div className={cn("mt-3", proseClass)}>
              <ol>
                <li>
                  Completa el formulario de esta página con el correo de tu
                  cuenta. Si entras con Google, usa el correo de esa cuenta.
                </li>
                <li>Confirma en el cuadro de diálogo que quieres continuar.</li>
                <li>
                  Recibirás un número de solicitud. Verificaremos que la
                  petición viene del titular de la cuenta, escribiéndote al
                  mismo correo.
                </li>
                <li>
                  Eliminamos la cuenta en un máximo de 30 días y te avisamos
                  cuando termine.
                </li>
              </ol>
              <p>
                También puedes pedirlo por correo a{" "}
                <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>,
                escribiendo desde la dirección de tu cuenta. Si ya no tienes
                acceso a ese correo, cuéntanoslo en el{" "}
                <Link href="/soporte">formulario de soporte</Link> y buscaremos
                otra forma de verificarte. Las cuentas de conductor las crea y
                gestiona un administrador, así que coordinamos la baja con la
                operación.
              </p>
            </div>
          </section>

          <section aria-labelledby="eliminados-titulo">
            <h2 id="eliminados-titulo" className={h2}>Qué datos se eliminan</h2>
            <div className={cn("mt-3", proseClass)}>
              <ul>
                <li>Tu perfil: nombre, alias, correo, teléfono y foto (el archivo se borra).</li>
                <li>Tus credenciales: contraseña (hash), vínculo con Google y secreto de la verificación en dos pasos.</li>
                <li>Todas tus sesiones y los tokens de notificaciones push de tus dispositivos.</li>
                <li>Tus preferencias y tus líneas y paraderos favoritos.</li>
                <li>Tu historial de viajes: vinculaciones a buses y solicitudes de parada.</li>
                <li>Los avisos que recibiste y los códigos de verificación pendientes.</li>
              </ul>
            </div>
          </section>

          <section aria-labelledby="conservados-titulo">
            <h2 id="conservados-titulo" className={h2}>Qué datos se conservan y por qué</h2>
            <div className={cn("mt-3", proseClass)}>
              <ul>
                <li>
                  <strong>Registros de la operación.</strong> Los viajes,
                  turnos, estados de vehículos e incidencias son registros del
                  servicio, no de tu cuenta de pasajero, y no contienen tus
                  datos. Si eras conductor, los que llevan tu nombre se
                  conservan hasta 12 meses por razones operativas y de
                  seguridad, y después se borran o se anonimizan.
                </li>
                <li>
                  <strong>Registros técnicos del servidor.</strong> Método,
                  ruta, código de respuesta y duración de las solicitudes, sin
                  su contenido. Se conservan hasta 30 días para detectar fallas
                  y abusos.
                </li>
                <li>
                  <strong>Datos exigidos por ley.</strong> Si una norma o una
                  autoridad nos obliga a guardar algo, o lo necesitamos para
                  defendernos de un reclamo, lo conservamos solo por ese
                  motivo y por el tiempo que corresponda.
                </li>
              </ul>
            </div>
          </section>

          <Alert variant="destructive">
            <TriangleAlert aria-hidden />
            <AlertTitle>Esta acción no se puede deshacer</AlertTitle>
            <AlertDescription>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>La eliminación es irreversible: no podremos recuperar tu cuenta.</li>
                <li>Pierdes tus favoritos, tu historial y tus preferencias.</li>
                <li>Se cierra tu sesión en todos los dispositivos.</li>
                <li>Para volver a usar VoyBus con cuenta tendrás que registrarte de nuevo.</li>
              </ul>
            </AlertDescription>
          </Alert>

          <section aria-labelledby="formulario-titulo">
            <h2 id="formulario-titulo" className={h2}>Solicitar la eliminación</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Más detalle sobre tus datos en la{" "}
              <Link
                href="/privacidad"
                className="font-medium text-primary underline underline-offset-4"
              >
                política de privacidad
              </Link>
              .
            </p>
            <div className="mt-4">
              <DeleteAccountForm />
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
