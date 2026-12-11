import Link from "next/link";
import { site } from "@/config/site";
import {
  LEGAL_UPDATED_ISO,
  LEGAL_UPDATED_LABEL,
  type LegalSection,
} from "@/components/legal/LegalDocument";

export const termsSummary =
  "Las reglas para usar VoyBus: qué ofrece la app, qué esperamos de ti, qué está prohibido y hasta dónde llega nuestra responsabilidad.";

const mail = (
  <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
);

export const termsSections: readonly LegalSection[] = [
  {
    id: "aceptacion",
    title: "Aceptación de los términos",
    body: (
      <>
        <p>
          Al crear una cuenta o usar VoyBus aceptas estos términos y la{" "}
          <Link href="/privacidad">política de privacidad</Link>. Al registrarte
          guardamos la fecha en que los aceptaste. Si no estás de acuerdo, no
          uses la app.
        </p>
        <p>
          VoyBus es un proyecto del curso Desarrollo de Soluciones Móviles de la
          Universidad Católica del Norte (UCN), sede Antofagasta. No es un
          servicio oficial de ninguna empresa de transporte ni de la autoridad
          de transporte.
        </p>
      </>
    ),
  },
  {
    id: "descripcion-del-servicio",
    title: "Descripción del servicio",
    body: (
      <>
        <p>VoyBus te permite, en Antofagasta:</p>
        <ul>
          <li>ver en un mapa las líneas, los paraderos y los buses en tiempo real;</li>
          <li>vincularte a un bus en viaje escaneando su código QR o ingresando su código manual;</li>
          <li>pedir al conductor que se detenga en un paradero de destino;</li>
          <li>recibir avisos push sobre tus líneas y tu viaje;</li>
          <li>guardar líneas y paraderos favoritos y consultar tu historial de viajes.</li>
        </ul>
        <p>
          Puedes usar la app sin cuenta, como invitado. Las funciones que
          dependen de tus datos, como favoritos, preferencias e historial,
          requieren una cuenta.
        </p>
      </>
    ),
  },
  {
    id: "cuentas-y-roles",
    title: "Cuentas y roles",
    body: (
      <>
        <p>Hay tres tipos de usuario:</p>
        <ul>
          <li>
            <strong>Pasajero.</strong> Se registra con correo, teléfono o
            Google, y debe verificar su correo o teléfono. Una cuenta que no se
            verifica en 48 horas se elimina.
          </li>
          <li>
            <strong>Conductor.</strong> Lo crea un administrador. Recibe un
            enlace de activación por correo, válido 72 horas, para fijar su
            contraseña. Informa su posición durante los viajes y puede reportar
            incidencias.
          </li>
          <li>
            <strong>Administrador.</strong> Gestiona líneas, recorridos,
            vehículos, turnos, conductores e incidencias.
          </li>
        </ul>
        <p>
          Eres responsable de la actividad de tu cuenta. Entrega datos reales,
          mantenlos al día y no compartas tu contraseña. La contraseña debe
          tener entre 8 y 15 caracteres, con mayúscula, minúscula, número y
          símbolo. Puedes reforzar tu cuenta con verificación en dos pasos. Si
          sospechas que alguien accedió a tu cuenta, cámbiala y avísanos a{" "}
          {mail}.
        </p>
      </>
    ),
  },
  {
    id: "condiciones-de-uso",
    title: "Condiciones de uso",
    body: (
      <>
        <ul>
          <li>
            Para pedir una parada debes estar vinculado a un bus con un viaje
            en curso. Cada vinculación admite una solicitud abierta a la vez, y
            solo puedes cancelarla mientras figura como «enviada».
          </li>
          <li>
            Los avisos push requieren que aceptes el permiso de notificaciones
            en tu teléfono. Algunos avisos operativos, como las alertas de parada, no
            se pueden desactivar.
          </li>
          <li>
            La cámara se usa para escanear el QR del bus y para tu foto de
            perfil. La ubicación se usa para mostrarte paraderos cercanos.
            Puedes revocar estos permisos en los ajustes del teléfono; algunas
            funciones dejarán de estar disponibles.
          </li>
          <li>
            Necesitas conexión a internet. No respondemos por los costos de
            datos de tu plan móvil.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "responsabilidades-del-usuario",
    title: "Responsabilidades del usuario",
    body: (
      <>
        <ul>
          <li>Usar la app de buena fe y solo con fines de transporte.</li>
          <li>Pedir una parada solo si de verdad vas a bajar en ella.</li>
          <li>Respetar al conductor, a los demás pasajeros y las normas del viaje.</li>
          <li>Cuidar tu dispositivo y tus credenciales.</li>
          <li>
            Si eres conductor: no usar la app mientras manejas, reportar las
            incidencias con veracidad y mantener activo el GPS durante el viaje.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "usos-prohibidos",
    title: "Usos prohibidos",
    body: (
      <>
        <p>Está prohibido:</p>
        <ul>
          <li>enviar solicitudes de parada falsas o repetidas para molestar al conductor o alterar el servicio;</li>
          <li>hacerte pasar por un conductor, un administrador u otra persona;</li>
          <li>escanear códigos QR de buses en los que no viajas, o probar códigos manuales, para manipular viajes ajenos;</li>
          <li>automatizar el uso de la API (scripts, bots, rastreo masivo) o eludir sus límites de uso;</li>
          <li>intentar acceder a cuentas, fotos o datos de otras personas, o a áreas reservadas a administradores;</li>
          <li>enviar posiciones GPS falsas o manipular los datos de un viaje;</li>
          <li>subir fotos o textos ilegales, ofensivos o que no te pertenezcan;</li>
          <li>interferir con el funcionamiento del servidor o intentar vulnerar su seguridad;</li>
          <li>copiar o revender los datos de la app sin autorización.</li>
        </ul>
        <p>
          Si incumples estas reglas, podemos limitar tu acceso, deshabilitar tu
          cuenta o, si corresponde, informar a las autoridades.
        </p>
      </>
    ),
  },
  {
    id: "propiedad-intelectual",
    title: "Propiedad intelectual",
    body: (
      <>
        <p>
          El nombre VoyBus, el logotipo, el diseño de la app y de este sitio y
          su código pertenecen al equipo del proyecto, salvo los componentes de
          código abierto, que mantienen sus propias licencias. Te damos una
          licencia personal, limitada y revocable para usar la app. No puedes
          copiarla, modificarla ni distribuirla.
        </p>
        <p>
          Los mapas usan datos de OpenStreetMap, © colaboradores de
          OpenStreetMap, bajo licencia ODbL. Las fotos que subes siguen siendo
          tuyas: nos autorizas solo a almacenarlas y mostrarlas para el
          funcionamiento del servicio.
        </p>
      </>
    ),
  },
  {
    id: "eliminacion-de-cuentas",
    title: "Eliminación de cuentas",
    body: (
      <>
        <p>
          Puedes eliminar tu cuenta cuando quieras desde la app, en Perfil →
          Seguridad → Eliminar cuenta, o pedirlo en la página{" "}
          <Link href="/eliminar-cuenta">Eliminar cuenta</Link>. Es permanente:
          pierdes favoritos, historial, preferencias y sesiones.
        </p>
        <p>
          Nosotros podemos deshabilitar o eliminar una cuenta que incumpla
          estos términos, que no se haya verificado a tiempo o que se use para
          dañar el servicio. Qué datos se borran y cuáles se conservan está
          explicado en la política de privacidad.
        </p>
      </>
    ),
  },
  {
    id: "limitacion-de-responsabilidad",
    title: "Limitación de responsabilidad",
    body: (
      <>
        <ul>
          <li>
            Las posiciones de los buses y los horarios son estimados. Dependen
            del GPS del conductor, de la conexión y del tráfico, y pueden
            tener retrasos o errores. Un bus sin señal por más de 10 minutos
            deja de mostrarse.
          </li>
          <li>
            Pedir una parada no la garantiza. La parada final depende del
            conductor, de las condiciones de la vía y de que se active el
            timbre. Mantén siempre el aviso por timbre como respaldo.
          </li>
          <li>
            Ofrecemos VoyBus «tal como está», sin garantía de funcionamiento
            continuo. Puede haber interrupciones por mantención, fallas de
            terceros (Google, Expo, el proveedor de correo, el hosting) o de tu
            conexión.
          </li>
          <li>
            En la medida que la ley lo permita, no respondemos por perjuicios
            indirectos derivados de usar la app, como atrasos, bajadas
            perdidas o conexiones de viaje no concretadas.
          </li>
        </ul>
        <p>
          Nada de esto limita los derechos que la Ley 19.496 sobre protección
          de los derechos de los consumidores te reconoce y que no se pueden
          renunciar.
        </p>
      </>
    ),
  },
  {
    id: "modificaciones-del-servicio",
    title: "Modificaciones del servicio y de los términos",
    body: (
      <>
        <p>
          Podemos cambiar, suspender o terminar funciones de VoyBus, y
          actualizar estos términos. Si el cambio es relevante, lo avisaremos en
          la app o por correo antes de que rija. Si sigues usando la app
          después, entendemos que aceptas la nueva versión. Si no estás de
          acuerdo, puedes eliminar tu cuenta.
        </p>
      </>
    ),
  },
  {
    id: "ley-aplicable-y-contacto",
    title: "Ley aplicable y contacto",
    body: (
      <>
        <p>
          Estos términos se rigen por las leyes de la República de Chile.
          Cualquier controversia se someterá a los tribunales ordinarios de
          justicia con competencia en Antofagasta, sin perjuicio de los
          derechos que la ley te reconoce como consumidor.
        </p>
        <p>
          Para dudas sobre estos términos, escribe a {mail} o usa el{" "}
          <Link href="/soporte">formulario de soporte</Link>.
        </p>
      </>
    ),
  },
  {
    id: "fecha-de-actualizacion",
    title: "Fecha de última actualización",
    body: (
      <p>
        Estos términos se actualizaron por última vez el{" "}
        <time dateTime={LEGAL_UPDATED_ISO}>{LEGAL_UPDATED_LABEL}</time>.
      </p>
    ),
  },
];
