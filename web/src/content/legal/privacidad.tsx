import Link from "next/link";
import { site } from "@/config/site";
import {
  LEGAL_UPDATED_ISO,
  LEGAL_UPDATED_LABEL,
  type LegalSection,
} from "@/components/legal/LegalDocument";

export const privacySummary =
  "Qué datos guarda VoyBus, para qué los usa, con quién los comparte, cuánto tiempo los conserva y cómo puedes pedir su eliminación.";

const mail = (
  <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
);

const cell = "border-b border-border py-2 pr-4 align-top";
const head = "border-b border-border py-2 pr-4 font-semibold";

export const privacySections: readonly LegalSection[] = [
  {
    id: "responsable",
    title: "Responsable",
    body: (
      <>
        <p>
          VoyBus es una aplicación móvil de transporte público para Antofagasta,
          Chile. Es un proyecto del curso Desarrollo de Soluciones Móviles de la
          Universidad Católica del Norte (UCN), sede Antofagasta. El equipo de
          estudiantes que desarrolla y opera el proyecto es el responsable del
          tratamiento de tus datos personales.
        </p>
        <p>
          Puedes escribirnos para cualquier consulta sobre esta política a {mail}.
        </p>
      </>
    ),
  },
  {
    id: "informacion-que-recopilamos",
    title: "Información que recopilamos",
    body: (
      <>
        <p>
          Solo guardamos lo que la app necesita para funcionar. Depende de cómo
          la uses: sin cuenta (modo invitado), como pasajero con cuenta, o como
          conductor.
        </p>
        <h3>Si creas una cuenta</h3>
        <ul>
          <li>Nombre, y un alias opcional de hasta 15 caracteres.</li>
          <li>Correo electrónico o teléfono, según cómo te registres.</li>
          <li>
            Contraseña, que se guarda solo como hash (nunca en texto legible).
            Si entras con Google, no recibimos tu contraseña de Google.
          </li>
          <li>
            Forma de acceso (correo, teléfono o Google) y el identificador que
            Google asigna a tu cuenta.
          </li>
          <li>Foto de perfil, si decides subir una.</li>
          <li>
            Rol de la cuenta, estado, fecha de verificación y fecha en que
            aceptaste los términos.
          </li>
          <li>
            Datos de seguridad: si activaste la verificación en dos pasos (el
            secreto se guarda cifrado), intentos fallidos de ingreso y bloqueos
            temporales.
          </li>
          <li>Preferencias: tema, idioma y avisos que activaste o desactivaste.</li>
          <li>Líneas y paraderos que marcaste como favoritos.</li>
          <li>
            Historial de viajes: los buses a los que te vinculaste y las
            solicitudes de parada que hiciste, con sus fechas y estados.
          </li>
          <li>Avisos que te enviamos y si los leíste.</li>
        </ul>
        <h3>Si usas la app como invitado</h3>
        <ul>
          <li>Un identificador aleatorio de sesión, con su fecha de último uso.</li>
          <li>
            Las vinculaciones a buses, solicitudes de parada y avisos de esa
            sesión.
          </li>
          <li>El token de notificaciones push del dispositivo, si lo aceptas.</li>
        </ul>
        <h3>Si eres conductor</h3>
        <ul>
          <li>
            Los datos de cuenta anteriores y tu RUT, que registra el
            administrador al crear tu cuenta.
          </li>
          <li>
            Tu ubicación GPS, solo mientras tienes un viaje en curso. La app la
            envía cada 5 segundos o cada 10 metros.
          </li>
          <li>
            Turnos, viajes y las incidencias que reportes (tipo, gravedad,
            descripción y foto opcional).
          </li>
        </ul>
        <h3>Datos del dispositivo y de la conexión</h3>
        <ul>
          <li>
            Token de Expo Push, plataforma (Android o iOS) y última vez que se
            usó, para enviarte avisos.
          </li>
          <li>
            Sesiones activas (identificador y vencimiento), para poder cerrarlas.
          </li>
          <li>
            Registros técnicos del servidor: método, ruta, código de respuesta y
            duración de cada solicitud. No guardan el contenido de lo que
            envías. La dirección IP se usa para limitar intentos abusivos.
          </li>
        </ul>
        <h3>Ubicación del pasajero</h3>
        <p>
          La app pide permiso de ubicación para mostrarte los paraderos
          cercanos. No guardamos tu posición en la base de datos ni la asociamos
          a tu cuenta, y la vinculación con un bus se hace con el código QR o un
          código manual, no con tu ubicación. La cámara se usa solo para
          escanear el QR del bus y, si lo eliges, para tu foto de perfil.
        </p>
      </>
    ),
  },
  {
    id: "para-que-usamos-los-datos",
    title: "Para qué usamos los datos",
    body: (
      <>
        <ul>
          <li>Crear y proteger tu cuenta, verificar tu correo o teléfono y recuperar el acceso.</li>
          <li>Mostrar en el mapa los buses y paraderos, y guardar tus favoritos.</li>
          <li>Transmitir tu solicitud de parada al conductor del bus al que te vinculaste.</li>
          <li>
            Enviarte avisos push: paradero próximo, cambios en el viaje e
            incidencias que afecten tus líneas.
          </li>
          <li>Mostrarte tu historial de viajes.</li>
          <li>
            Operar el servicio: asignar turnos, detectar desvíos y revisar
            incidencias.
          </li>
          <li>Prevenir abusos, fraudes y accesos no autorizados.</li>
          <li>Responder tus consultas de soporte.</li>
        </ul>
        <p>
          No vendemos tus datos ni los usamos para publicidad. Usamos solo lo
          necesario para cada finalidad.
        </p>
      </>
    ),
  },
  {
    id: "servicios-externos",
    title: "Servicios externos",
    body: (
      <>
        <p>
          Para funcionar, VoyBus usa servicios de terceros. Cada uno recibe solo
          los datos que necesita:
        </p>
        <ul>
          <li>
            <strong>Google Sign-In.</strong> Si eliges entrar con Google,
            Google verifica tu identidad y nos entrega tu nombre, correo e
            identificador. Aplica la política de privacidad de Google.
          </li>
          <li>
            <strong>Expo Push Notifications.</strong> Enviamos los avisos a
            través del servicio de Expo, que recibe el token del dispositivo y
            el texto del aviso.
          </li>
          <li>
            <strong>Proveedor de correo (SMTP).</strong> Los códigos de
            verificación y los enlaces de recuperación de contraseña o
            activación se envían por un servidor de correo. Recibe tu dirección
            y el contenido del mensaje.
          </li>
          <li>
            <strong>Hosting de la API y base de datos PostgreSQL.</strong> Tus
            datos viven en una base PostgreSQL que opera un proveedor de
            infraestructura en la nube, junto con el servidor de la API y la
            carpeta donde se guardan las fotos.
          </li>
          <li>
            <strong>OpenStreetMap y Leaflet.</strong> El mapa se dibuja con
            Leaflet sobre teselas de OpenStreetMap. Al cargar el mapa, el
            servidor de teselas ve la dirección IP de tu dispositivo y la zona
            que miras.
          </li>
          <li>
            <strong>OpenRouteService (HeiGIT).</strong> Calculamos el trazado
            de cada recorrido enviando solo coordenadas de paraderos. No
            recibe datos de personas.
          </li>
        </ul>
        <p>
          Además, la ley puede obligarnos a entregar información a una autoridad
          competente. En ese caso, revisamos que la solicitud sea válida.
        </p>
      </>
    ),
  },
  {
    id: "almacenamiento-y-proteccion",
    title: "Almacenamiento y protección",
    body: (
      <>
        <ul>
          <li>
            Las contraseñas se guardan con bcrypt, un hash lento pensado para
            contraseñas.
          </li>
          <li>
            El secreto de la verificación en dos pasos (TOTP) se cifra con
            AES-256-GCM antes de guardarse.
          </li>
          <li>
            Los códigos de verificación y los enlaces de recuperación se
            guardan como hash SHA-256 y se pueden usar una sola vez.
          </li>
          <li>
            Las sesiones usan tokens JWT firmados, que duran 7 días y se pueden
            revocar. Si cambias la contraseña, las sesiones anteriores dejan
            de valer.
          </li>
          <li>
            Los intentos fallidos de ingreso se limitan: tras 5 errores, la
            cuenta se bloquea 15 minutos.
          </li>
          <li>
            Las fotos se revisan por su tipo real, se reducen y se les quitan
            los metadatos. Tienen un nombre aleatorio y solo pueden verlas su
            dueño y los administradores.
          </li>
          <li>
            Las comunicaciones entre la app y el servidor van por HTTPS, y la
            API aplica cabeceras de seguridad y límites por dirección IP.
          </li>
          <li>
            Los tokens de notificaciones y el contenido de los avisos no se
            escriben en los registros del servidor.
          </li>
        </ul>
        <p>
          Ningún sistema es invulnerable. Si detectamos un incidente que afecte
          tus datos personales, te avisaremos por el medio de contacto que
          tengamos y a las autoridades que corresponda.
        </p>
      </>
    ),
  },
  {
    id: "plazos-de-retencion",
    title: "Plazos de retención",
    body: (
      <>
        <p>
          Conservamos cada dato solo el tiempo que se necesita. Los plazos
          marcados con * son los que aplica hoy el sistema de forma automática.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <caption className="sr-only">Plazos de retención por tipo de dato</caption>
            <thead>
              <tr>
                <th scope="col" className={head}>Dato</th>
                <th scope="col" className={head}>Plazo</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={cell}>Cuenta, preferencias y favoritos</td>
                <td className={cell}>Mientras tengas la cuenta. Si la eliminas desde la app, se borran en el momento*; si lo pides por la web o por correo, en un máximo de 30 días.</td>
              </tr>
              <tr>
                <td className={cell}>Cuenta sin verificar</td>
                <td className={cell}>48 horas*</td>
              </tr>
              <tr>
                <td className={cell}>Sesión de usuario</td>
                <td className={cell}>7 días de vigencia*</td>
              </tr>
              <tr>
                <td className={cell}>Sesión de invitado</td>
                <td className={cell}>Caduca a las 24 horas sin actividad*. Sus registros se borran 30 días después*.</td>
              </tr>
              <tr>
                <td className={cell}>Avisos recibidos</td>
                <td className={cell}>90 días*</td>
              </tr>
              <tr>
                <td className={cell}>Tokens de notificaciones push</td>
                <td className={cell}>Se borran tras 90 días sin uso*</td>
              </tr>
              <tr>
                <td className={cell}>Códigos de verificación y enlaces</td>
                <td className={cell}>Vencen en 15 minutos (códigos), 30 minutos (recuperación) o 72 horas (activación de conductor)*</td>
              </tr>
              <tr>
                <td className={cell}>Historial de viajes y solicitudes de parada</td>
                <td className={cell}>Mientras tengas la cuenta. Al eliminarla se borran.</td>
              </tr>
              <tr>
                <td className={cell}>Incidencias, turnos y viajes de conductores</td>
                <td className={cell}>Hasta 12 meses después de cerrada la cuenta, por razones operativas y de seguridad.</td>
              </tr>
              <tr>
                <td className={cell}>Registros técnicos del servidor</td>
                <td className={cell}>Hasta 30 días.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </>
    ),
  },
  {
    id: "como-eliminar-tus-datos",
    title: "Cómo eliminar tus datos",
    body: (
      <>
        <p>
          Puedes eliminar tu cuenta en cualquier momento desde la app, en
          Perfil → Seguridad → Eliminar cuenta, y se borra en el momento. Si no
          puedes entrar, pídelo en{" "}
          <Link href="/eliminar-cuenta">la página de eliminación de cuenta</Link>.
          Allí encuentras el procedimiento, qué se borra, qué se conserva y por
          qué.
        </p>
        <p>
          Si usas VoyBus como invitado, no hay cuenta que borrar: tu sesión
          caduca sola a las 24 horas sin actividad y sus registros se borran 30
          días después.
        </p>
      </>
    ),
  },
  {
    id: "tus-derechos",
    title: "Tus derechos",
    body: (
      <>
        <p>
          La Ley 19.628 sobre protección de la vida privada, con las
          modificaciones de la Ley 21.719, te reconoce estos derechos sobre tus
          datos personales:
        </p>
        <ul>
          <li><strong>Acceso:</strong> saber qué datos tuyos tratamos y recibir una copia.</li>
          <li><strong>Rectificación:</strong> corregir datos inexactos o incompletos.</li>
          <li><strong>Supresión:</strong> pedir que borremos tus datos cuando ya no sean necesarios o retires tu consentimiento.</li>
          <li><strong>Oposición:</strong> oponerte a un tratamiento determinado.</li>
          <li><strong>Portabilidad:</strong> recibir tus datos en un formato estructurado y de uso común.</li>
        </ul>
        <p>
          Para ejercerlos, escribe a {mail} desde el correo de tu cuenta. Te
          responderemos en un máximo de 30 días. Algunos datos puedes
          corregirlos tú mismo en la app, como tu nombre, tu alias, tu foto y
          tu correo.
        </p>
        <p>
          Si crees que no respetamos tus derechos, puedes reclamar ante la
          Agencia de Protección de Datos Personales.
        </p>
      </>
    ),
  },
  {
    id: "contacto",
    title: "Contacto",
    body: (
      <>
        <p>
          Para dudas sobre privacidad, escribe a {mail}. También puedes usar el{" "}
          <Link href="/soporte">formulario de soporte</Link>, eligiendo el
          asunto «Privacidad».
        </p>
      </>
    ),
  },
  {
    id: "fecha-de-actualizacion",
    title: "Fecha de última actualización",
    body: (
      <p>
        Esta política se actualizó por última vez el{" "}
        <time dateTime={LEGAL_UPDATED_ISO}>{LEGAL_UPDATED_LABEL}</time>. Si la
        cambiamos de forma relevante, lo avisaremos en la app o por correo
        antes de que el cambio rija.
      </p>
    ),
  },
];
