# VoyBus · Decisiones de requerimientos para el backend

Oct 12, 2026 · @Gabriel

Las 86 consultas quedan resueltas para empezar el backend: 37 con respuesta oficial del CEO y del ayudante, y 49 con una decisión propuesta por el equipo. Antes de implementarlas, conviene confirmar 8 puntos con el CEO (sección final). Las propuestas se documentan en el README, como pidió el ayudante.

## Parámetros

Los valores que ajusta el administrador se guardan en `operation_settings`; el resto, en variables de entorno o constantes del backend.

| Parámetro | Valor | Dónde | Consulta |
| --- | --- | --- | --- |
| Sesión de usuario (JWT) | 7 días; se revoca al cerrar sesión, cambiar la contraseña o deshabilitar la cuenta | config | C15, C16 |
| Sesión de invitado | Vence a las 24 h sin actividad | config | C06 |
| Bloqueo por intentos fallidos | 5 intentos seguidos por cuenta bloquean 15 min | config | C14, C18 |
| Código de verificación (correo y SMS) | 6 dígitos, vence en 15 min, reenvío tras 60 s, máximo 5 intentos | config | C10, C12 |
| Enlace de recuperación | 30 min, un solo uso | config | C19 |
| Código de recuperación por SMS | 6 dígitos, 10 min, máximo 5 intentos | config | C20 |
| Enlace de activación del conductor | 72 h, un solo uso | config | C07 |
| 2FA (TOTP) | 6 dígitos, paso de 30 s, tolerancia de un paso | config | C13 |
| Contraseña | 8 a 15 caracteres con mayúscula, minúscula, número y símbolo ASCII; sin espacios | config | C09 |
| Foto de perfil | JPG o PNG, máximo 2 MB, reescalada a 512 × 512 px | config | C22 |
| Foto de incidencia | JPG o PNG, máximo 5 MB, reescalada a 1600 px de lado mayor | config | C61 |
| Alias | 1 a 15 caracteres A–Z y 0–9, único sin distinguir mayúsculas | config | C23 |
| Envío de GPS del conductor | Cada 5 s o cada 10 m, solo con viaje en curso | config (app) | C05 |
| Precisión mínima del GPS | Se descartan lecturas con precisión peor que 50 m | config | C03 |
| Radio de paso por paradero | 40 m, medido contra el tramo entre dos posiciones (≤ 30 s entre ellas) | operation\_settings | C03, C51 |
| Ubicación atrasada | 30 s sin datos | operation\_settings | C04 |
| Ubicación perdida | 120 s sin datos; genera avisos | operation\_settings | C04, C85 |
| Ocultar vehículo al pasajero | 10 min sin datos | config | C43 |
| Distancia mínima para pedir el siguiente paradero | 150 m | operation\_settings | C49 |
| Cercanía pasajero–vehículo | 200 m | operation\_settings | C46 |
| Desvío de ruta | Más de 100 m del trazado durante 60 s | config | C78 |
| Tolerancia de atraso | 5 min | operation\_settings | C62, C74 |
| Inicio anticipado | Turno: 30 min antes; viaje: 15 min antes | config | C53 |
| Recordatorio de turno | 30 min antes del inicio | config | C83 |
| Turno no realizado | 1 h después de su término previsto sin iniciarse | config | C64 |
| Cierre automático en el terminal | 15 min después de llegar al último paradero | config | C55 |
| Plazo para justificar atrasos | 24 h después del término del turno | config | C63 |
| Nuevo episodio de pérdida de GPS | Tras 60 s de señal estable | config | C84 |
| Retención de avisos | 90 días | config | C82 |
| Paginación del historial | 20 registros por página | config | C32 |

## Convenciones del backend

Estas decisiones aplican a todos los módulos y conviene fijarlas antes del primer endpoint.

- **Fechas y zona horaria.** La BD y la API usan UTC en ISO 8601. Los horarios de recorridos y turnos se interpretan en `America/Santiago`, con cambio de horario, usando Luxon.
- **Formato de la API.** Rutas bajo `/api/v1` y cuerpos JSON validados con zod. Errores como `{ error: { code, message, details } }` y listas como `{ items, total, page, pageSize }`.
- **Conflictos.** Una acción que afecta registros existentes (desactivar, deshabilitar) responde `409` con la lista de afectados; se confirma reenviándola con `force=true`.
- **Sesiones.** JWT HS256 de 7 días con su `jti` en la tabla `sessions`; el middleware rechaza sesiones revocadas o vencidas. El invitado recibe un JWT de rol `GUEST` cuya vigencia se controla en `guest_sessions.expires_at`.
- **Tiempo real.** El conductor envía posiciones por REST en lotes (`POST /driver/trips/:id/locations`), lo que funciona con la app en segundo plano. El servidor detecta paraderos, guarda la última posición y difunde por Socket.IO a las salas `line:{id}`, `trip:{id}` y `admin`. Al reconectar, el cliente pide el estado actual por REST.
- **Trazado de recorridos.** Un `RoutingProvider` con OpenRouteService calcula el trazado al guardar un recorrido. El plan gratuito permite 2.000 consultas de rutas al día y hasta 50 puntos por ruta, de sobra porque solo se consulta al guardar.
- **Push.** Expo Push Service con el SDK oficial de Node y una tabla `push_tokens`. En Android, el push no funciona en Expo Go desde el SDK 53: hace falta un development build con credenciales FCM. Si no se logra, los avisos siguen dentro de la app (tabla `notifications` y Socket.IO).
- **Correo y SMS en desarrollo.** nodemailer contra Mailpit (Docker) para ver los correos. El SMS se simula con un proveedor que escribe el código en el log del servidor, nunca en la respuesta HTTP.
- **Seguridad.** bcrypt con costo 12, helmet, límite de solicitudes por IP en `/auth` y mensajes genéricos en ingreso y recuperación, sin revelar si la cuenta existe. El secreto TOTP se cifra con AES-256-GCM y las fotos se reprocesan con sharp para quitar metadatos.
- **SQLite.** Modo WAL y claves foráneas activas; de cada viaje solo se guarda la última posición.
- **Seeds.** Admin con el correo del CEO (`ADMIN_SEED_EMAIL`), 3 líneas, al menos 10 paraderos y 10 vehículos, conductores, turnos de hoy y viajes en curso para el simulador.

La regla de contraseña de C09 queda así (los 32 símbolos ASCII aceptados se listan en el README):

```js
// 8 a 15 caracteres ASCII imprimibles sin espacio: mayúscula, minúscula, número y símbolo
const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!-\/:-@\[-`{-~])[!-~]{8,15}$/;
```

## Decisiones transversales (C01–C07)

Las respuestas oficiales fijan la arquitectura: una sola app, push por explorar y paraderos superados solo con evidencia del GPS.

| Consulta | Decisión | Origen |
| --- | --- | --- |
| C01 · Plataforma del administrador | Misma app móvil, con flujos y permisos por rol; no hay panel web. Las rutas de administración van bajo `/api/v1/admin` y exigen rol ADMIN. | Oficial |
| C02 · Push | Explorar push para recibir avisos con la app cerrada; si hay una dificultad técnica importante, se revisa en próximas entregas. Cada aviso se guarda en `notifications` y se envía por push si hay token y la preferencia lo permite. | Oficial |
| C03 · Paradero superado | Superado cuando, respetando el orden, el GPS del conductor pasa dentro del radio del paradero (40 m, propuesta). Si el vehículo alcanza un paradero posterior sin registrar uno anterior, ese queda «sin registro» para revisión del admin, no como superado. | Oficial |
| C04 · Ubicación atrasada | Atrasada a los 30 s sin datos y perdida a los 120 s, cuando se generan avisos. Ambos valores los edita el admin. | Propuesta |
| C05 · Frecuencia de ubicación | El conductor envía su posición cada 5 s o 10 m por REST en lotes. El servidor difunde la última posición por Socket.IO; los mapas no hacen polling. | Propuesta |
| C06 · Invitado | Sesión temporal con un UUID generado por la app, sin identificar el dispositivo; vence a las 24 h sin actividad (propuesta). Solo usa las funciones del viaje actual y su actividad no pasa a la cuenta al registrarse. | Oficial |
| C07 · Cuentas de conductor y admin | Admins solo por seeder, con el correo del CEO como admin. Los conductores los crea un admin, sin registro libre. Todos tienen perfil, foto, recuperación y 2FA. Propuesta: el conductor recibe un enlace de activación de 72 h para crear su contraseña. | Oficial |

## Acceso y cuentas (C08–C32)

Todo el módulo tiene respuesta oficial; las cifras que el ayudante dejó abiertas se fijan en Parámetros y se marcan como propuesta.

| Consulta | Decisión | Origen |
| --- | --- | --- |
| C08 · Planes y contenido explícito | Fuera del alcance; no se implementan. | Oficial |
| C09 · Contraseña | Regla de ACC-01 para registro, cambio y recuperación: 8 a 15 caracteres con mayúscula, minúscula, número y símbolo. Los símbolos aceptados van en el README (ver Convenciones). | Oficial |
| C10 · Registro con teléfono | Teléfono en formato E.164 (+569…) y contraseña; el número se verifica con un código por SMS. En desarrollo el SMS se simula, pero el código se valida de verdad. | Oficial |
| C11 · Apple y métodos de acceso | Apple sale del proyecto. Cada cuenta conserva el método con que se creó: correo, teléfono o Google. Propuesta: si alguien entra con Google con un correo ya registrado, se rechaza y se le indica su método. | Oficial |
| C12 · Verificación de la cuenta | Código de 6 dígitos para correo y teléfono (propuesta), con vencimiento y reenvío. Una cuenta sin verificar recibe instrucciones y mientras tanto usa las funciones de invitado. | Oficial |
| C13 · Verificación en dos pasos | Disponible para todos los roles, opcional y activable desde Configuración (TOTP con otplib). Si se pierde el autenticador, un admin la restablece tras comprobar la identidad, y queda registrado. | Oficial |
| C14 · Intentos fallidos | 5 intentos seguidos por cuenta bloquean el ingreso 15 min (propuesta). Se controla en el servidor con `failed_login_attempts` y `locked_until`, sin bloqueo por dispositivo. | Oficial |
| C15 · Duración de la sesión | La sesión sobrevive al cerrar la app y vence a los 7 días (propuesta); luego se pide iniciar sesión. Sin gestión de sesiones simultáneas. | Oficial |
| C16 · Cerrar sesión | La app borra el token y los datos privados locales, y el servidor revoca la sesión si hay conexión. Perfil, favoritos e historial siguen en el servidor. | Oficial |
| C17 · Cerrar sesión con viaje activo | La solicitud del pasajero sigue vigente hasta su cierre normal. Si el conductor tiene un viaje en curso, la app le advierte y ofrece finalizarlo; cerrar sesión no lo finaliza. | Oficial |
| C18 · Intentos al cambiar contraseña | Mismos valores y mismo contador que ACC-02. Solo cuenta la contraseña actual incorrecta; los errores de formato o de confirmación no. | Oficial |
| C19 · Enlace de recuperación | Un solo uso y 30 min, guardado como hash. Propuesta: abre una página simple servida por Express para fijar la nueva contraseña. Al usarlo se revocan las sesiones. | Oficial |
| C20 · Recuperación sin correo | Cuentas con teléfono: código por SMS al número verificado. Cuentas de Google: recuperan por Google y no ven el cambio de contraseña. | Oficial |
| C21 · Indicador de fuerza | Opcional; no se implementa en el backend. La API devuelve qué requisitos faltan para mostrarlos. | Oficial |
| C22 · Foto de perfil | JPG o PNG hasta 2 MB (propuesta), con vista previa. El servidor valida el tipo real, reescala con sharp y quita metadatos. Quitarla vuelve a la imagen predeterminada. | Oficial |
| C23 · Alias y nombre visible | Alias opcional de 1 a 15 caracteres A–Z y 0–9, único sin distinguir mayúsculas (columna `alias_normalized`). Propuesta para el nombre: 2 a 50 caracteres, letras con tildes, espacios, apóstrofo y guion. | Oficial |
| C24 · Cambio de teléfono o correo | El teléfono no se cambia. El correo se cambia verificando el nuevo antes de reemplazar el anterior (token EMAIL\_CHANGE). | Oficial |
| C25 · Favoritos | Se agregan y quitan desde el detalle de la línea (RED-01) y del paradero (RED-02); en Perfil se consultan y quitan. Requieren cuenta. | Oficial |
| C26 · Eliminar cuenta | No se implementa. Un admin puede deshabilitar cualquier cuenta: no inicia sesión, se revocan sus sesiones y se conservan sus registros. | Oficial |
| C27 · Privacidad | La actividad es privada y no hay funciones sociales; se elimina la opción `share_activity`. | Oficial |
| C28 · Idiomas | Solo español. | Oficial |
| C29 · Tipos de notificación | Preferencias por rol: pasajero (viaje, favoritos), conductor (recordatorios, cambios de turno) y admin (operativos). Propuesta: las alertas de parada y los avisos de GPS y del vehículo no se desactivan. | Oficial |
| C30 · Preferencias del invitado | Tema y avisos del viaje actual, guardados en el dispositivo; el backend no guarda nada. | Oficial |
| C31 · Contenido del historial | Un registro por viaje vinculado, con sus solicitudes en el detalle; sin solicitud se indica «Sin solicitud de parada». El destino no se presenta como bajada. | Oficial |
| C32 · Filtros del historial | Sin borrado automático. 20 registros por página, filtro por rango de fechas (un día = desde y hasta iguales) y por línea. | Oficial |

## Red de transporte (C33–C44)

Solo el trazado (C35) tiene respuesta oficial. El resto son propuestas para documentar; el tiempo estimado de llegada conviene confirmarlo.

| Consulta | Decisión | Origen |
| --- | --- | --- |
| C33 · ID duplicado | La visualización de vehículos pasa a ser RED-03 en la documentación del equipo. | Propuesta |
| C34 · Listado de líneas | Se muestran inicio y término del recorrido de ida. El estado combina el del admin (activa o suspendida) con «en horario», calculado con la hora de Chile. | Propuesta |
| C35 · Trazado del recorrido | El sistema calcula el trazado por las calles al guardar el recorrido y guarda geometría, distancia y duración estimada. Propuesta: OpenRouteService; si falla, el recorrido no se usa en nuevas asignaciones hasta recalcularlo. | Oficial |
| C36 · Días y horarios | Tabla `route_schedules` con un rango horario por día de la semana, así el fin de semana puede tener otro horario. No se muestra frecuencia. | Propuesta |
| C37 · Línea suspendida | El admin indica el motivo y, si quiere, una fecha estimada de reanudación, solo informativa. La suspensión termina cuando el admin reactiva la línea. | Propuesta |
| C38 · Búsqueda | Coincidencia parcial por código o nombre, sin distinguir mayúsculas ni tildes, sobre una columna normalizada `search_text`. | Propuesta |
| C39 · Paraderos en el mapa | La API entrega los paraderos del área visible (bbox) o cercanos a un punto. La ubicación del pasajero es opcional y no se guarda. | Propuesta |
| C40 · Paraderos desactivados | Se ocultan del mapa y de la búsqueda. En favoritos aparecen como «Paradero desactivado» y se pueden quitar; el historial los conserva. | Propuesta |
| C41 · Tiempo estimado de llegada | Fuera del alcance de esta etapa, porque ningún RF lo pide. Podría agregarse después con la geometría y la duración del recorrido. | Validar |
| C42 · Mapa sin línea elegida | Muestra todos los vehículos con viaje en curso del área visible, con el color de su línea; elegir una línea filtra. | Propuesta |
| C43 · Vehículo con ubicación atrasada | Se muestra en gris con la hora de su última actualización. A los 10 min sin datos se oculta al pasajero; el admin lo sigue viendo como «sin señal». | Propuesta |
| C44 · Datos de prueba | El seed crea turnos de hoy con 2 o 3 viajes en curso, y un script `npm run simulate` mueve esos vehículos por el trazado para demos y pruebas. | Propuesta |

## Viaje y solicitud de parada (C45–C52)

El QR y la cancelación tienen respuesta oficial. La validación de cercanía cambia la experiencia del pasajero, así que conviene confirmarla.

| Consulta | Decisión | Origen |
| --- | --- | --- |
| C45 · Código QR | El QR lleva una URL https con un código aleatorio del vehículo (`link_code`), distinto de la patente. Se lee desde el escáner de la app, o la cámara del teléfono abre la URL y esta lleva a la app. El admin genera e imprime el QR y puede regenerarlo. | Oficial |
| C46 · Validar que está a bordo | Al vincularse y al pedir parada, la app envía la ubicación del pasajero y el backend rechaza si está a más de 200 m de la última posición del vehículo. Exige pedir permiso de ubicación al pasajero. | Validar |
| C47 · Cambio de vehículo | Si ya está vinculado, el backend responde 409 con el viaje actual; la app ofrece desvincular y vincular en una sola operación. No hay desvinculación automática por distancia. | Propuesta |
| C48 · Cancelar o cambiar la solicitud | Se cancela solo mientras está ENVIADA (interpretación: antes de que el destino pase a «Próxima»). Para cambiar el destino se cancela y se crea otra, si el viaje sigue en curso. Una solicitud abierta a la vez. | Oficial |
| C49 · Anticipación mínima | No se puede pedir el siguiente paradero si el vehículo está a menos de 150 m; la app sugiere usar el timbre. | Propuesta |
| C50 · Solicitud sin conexión | Sin cola local: la app informa el error y permite reintentar. El POST acepta un `Idempotency-Key` para no duplicar la solicitud al reintentar. | Propuesta |
| C51 · Radio de «cerca» | 40 m, medidos contra el tramo entre dos posiciones consecutivas separadas por 30 s o menos; se descartan lecturas con precisión peor que 50 m. Pasar cerca nunca marca la solicitud como atendida. | Propuesta |
| C52 · Estados y motivos de cierre | Estados ENVIADA, PRÓXIMA y CERRADA. Motivos: paradero superado, viaje finalizado, viaje cancelado, desvinculado, cancelada por el pasajero y paso sin registro. Si al crearla el destino ya es el siguiente, nace en PRÓXIMA. | Propuesta |

## Conductor, turnos y vehículos (C53–C64)

Las incidencias tienen respuesta oficial. Quién devuelve un vehículo a servicio y qué pasa con el turno cuando el vehículo falla conviene confirmarlo.

| Consulta | Decisión | Origen |
| --- | --- | --- |
| C53 · Turno y viaje | Primero se inicia el turno, registrando el estado del vehículo. Los viajes se inician en el orden asignado, uno a la vez, desde 15 min antes de su hora; el turno, desde 30 min antes. | Propuesta |
| C54 · GPS en segundo plano | El envío sigue con la app en segundo plano durante el viaje (expo-location con TaskManager), lo que requiere un development build. El servidor acepta lotes de posiciones con su hora. | Propuesta |
| C55 · Finalizar un viaje | Se puede finalizar antes del último paradero indicando un motivo; los pasajeros con solicitud reciben aviso. Si el conductor no lo finaliza, el servidor lo cierra 15 min después de llegar al terminal. Solo el admin cancela viajes. | Propuesta |
| C56 · Momento de la alerta | Alerta al crearse la solicitud y un recordatorio cuando ese paradero pasa a ser el siguiente. | Propuesta |
| C57 · Sonido de la alerta | En primer plano suena aunque el teléfono esté en silencio, una vez por alerta nueva o aumento del contador. En segundo plano llega como push de prioridad alta y respeta el modo del teléfono. | Propuesta |
| C58 · Descripción obligatoria | Obligatoria en «operativo con observaciones» y «fuera de servicio», con al menos 10 caracteres. | Propuesta |
| C59 · Quién cambia el estado | El conductor registra operativo, con observaciones o fuera de servicio. Solo el admin pone «en mantenimiento» y devuelve un vehículo a operativo desde mantenimiento o fuera de servicio. | Validar |
| C60 · Fuera de servicio en un turno | Si ocurre durante un viaje, la app obliga a finalizarlo con ese motivo y se avisa a los pasajeros. Los viajes pendientes quedan bloqueados y el admin, avisado, reasigna otro vehículo o los cancela. | Validar |
| C61 · Incidencias | Al reportarla se avisa de inmediato a los conductores con viajes en el mismo recorrido (interpretación de «al conductor») y luego al admin para revisión. Según la gravedad, el admin avisa a los pasajeros y puede cancelar el viaje. Campos: tipo, gravedad (baja, media, alta), comentario y foto opcional. | Oficial |
| C62 · Atrasos y términos anticipados | Se comparan con la tolerancia el inicio y el término del turno y el inicio de cada viaje. Término anticipado: turno que acaba antes de lo previsto menos la tolerancia, o viaje finalizado antes del último paradero. El resultado se guarda al evaluarlo. | Propuesta |
| C63 · Justificación | Opcional, una por turno, editable hasta 24 h después de su término. El admin la lee; no hay aprobación. | Propuesta |
| C64 · Viajes no realizados | Se puede cerrar el turno con viajes sin iniciar (la app advierte); esos viajes quedan cancelados como no realizados. Un turno que nunca se inicia pasa a NO\_REALIZADO 1 h después de su término previsto. | Propuesta |

## Administración (C65–C79)

La edición de recorridos, la gestión de incidencias y los indicadores tienen respuesta oficial. Los recorridos circulares y la ubicación del conductor fuera de un viaje conviene confirmarlos.

| Consulta | Decisión | Origen |
| --- | --- | --- |
| C65 · Editar recorridos | Obligatorio: los viajes en curso no cambian, porque al iniciar copian sus paraderos (`trip_stops`) y su geometría. Los viajes planificados usan la versión vigente al iniciarse. | Oficial |
| C66 · Desactivar elementos | Si hay viajes futuros afectados, la API responde 409 con la lista; con `force=true` se cancelan y se avisa a los conductores. Un paradero solo se desactiva si no está en recorridos activos. Los viajes en curso siguen. | Propuesta |
| C67 · Suspender frente a desactivar | Suspendida: visible con aviso y sin iniciar viajes nuevos, aunque se pueden planificar turnos. Desactivada: oculta y sin asignaciones nuevas. Suspender y reactivar avisan a quienes la tienen en favoritos. | Propuesta |
| C68 · Estructura de los recorridos | Hasta dos recorridos por línea (ida y vuelta), de 2 a 50 paraderos (límite del proveedor de rutas) y sin repetirlos en un mismo recorrido. Sin recorridos circulares en esta etapa. | Validar |
| C69 · Eliminar | Solo se desactiva. Excepción: se puede eliminar lo que nunca se usó en viajes ni asignaciones. | Propuesta |
| C70 · Vehículo deshabilitado | `is_enabled` es administrativo (el vehículo está en la flota y se puede asignar); `status` es su condición operativa. Uno deshabilitado no se asigna en ningún estado. | Propuesta |
| C71 · Deshabilitar con turnos | Mismo patrón que C66: 409 con los turnos afectados y `force=true` para cancelarlos. No se deshabilita a un conductor o vehículo con un viaje en curso. | Propuesta |
| C72 · Identificadores | Vehículo: número interno único, patente única normalizada y `link_code` aleatorio para el QR. Conductor: RUT con dígito verificador, único; contacto: correo para ingresar y teléfono opcional. | Propuesta |
| C73 · Gestión de incidencias | El admin cambia el estado de ABIERTA a REVISADA y a RESUELTA, y agrega una nota. Marcar el aviso como leído no cambia la incidencia. | Oficial |
| C74 · Tolerancia | Un valor global de 5 min por defecto, editable por el admin. Aplica al inicio y término del turno y al inicio de cada viaje; cambiarla no recalcula lo ya evaluado. | Propuesta |
| C75 · Modificar turnos | Turno programado: se edita o se cancela. Turno en curso: solo se modifican, agregan o cancelan viajes no iniciados, o se cambia el vehículo. Cada cambio avisa al conductor con el detalle. | Propuesta |
| C76 · Viajes del turno | Cada viaje empieza dentro del horario del turno y en orden creciente. No hay descanso mínimo obligatorio; solo se valida que los turnos no se superpongan. | Propuesta |
| C77 · Turnos recurrentes | Acción opcional «duplicar turno» para varios días, en una sola transacción. Queda para después del MVP. | Propuesta |
| C78 · Indicadores del monitoreo | Cumplimiento (viajes completos sobre programados), puntualidad, tiempo real frente al estimado, desvíos de ruta, vehículos y viajes activos, e incidencias por estado y gravedad. Propuesta: endpoint `/admin/metrics` con filtro de fechas y línea. | Oficial |
| C79 · Ubicación del conductor | Solo durante un viaje en curso, y coincide con la del vehículo. Fuera del viaje no se registra. | Validar |

## Notificaciones (C80–C86) y observaciones

Ninguna tiene respuesta oficial. La regla común es un aviso por evento, identificado con una clave única por destinatario.

| Consulta | Decisión | Origen |
| --- | --- | --- |
| C80 · Incidencias al pasajero | Cuando el admin decide avisar, llega a los pasajeros vinculados a viajes del recorrido y a quienes tienen la línea en favoritos. | Propuesta |
| C81 · Destino próximo | Se cambia el estado en pantalla y se crea un aviso STOP\_NEXT, que llega como push si la app está en segundo plano. También se avisa cuando una línea favorita vuelve a operar. | Propuesta |
| C82 · Mismo evento y retención | Cada aviso lleva una `dedup_key` única por destinatario, por ejemplo `STOP_NEXT:{solicitud}` o `GPS_LOST:{viaje}:{episodio}`. Se guardan 90 días y el usuario puede borrarlos. | Propuesta |
| C83 · Recordatorio de turno | 30 min antes del inicio, una vez por turno. | Propuesta |
| C84 · Avisos repetidos de GPS | Un aviso por episodio; un episodio nuevo cuenta solo tras 60 s de señal estable. | Propuesta |
| C85 · Pérdida de GPS o conexión | La app avisa localmente si pasan 30 s sin GPS o sin conexión. El servidor genera el aviso para el conductor y el admin a los 120 s sin datos. | Propuesta |
| C86 · Situación pendiente | Termina cuando se resuelve la condición: vuelve la ubicación, empieza el turno o se resuelve la incidencia. Una nueva ocurrencia genera un aviso nuevo. | Propuesta |
| Obs. · RNF de otra plantilla | Se interpretan con las entidades de VoyBus: catálogo = líneas y paraderos; pedido = vinculación y solicitud; despacho = ubicación del conductor. | Propuesta |

## Ciclos de vida

&#91;embedded content: ciclos de vida · 5 tablas, estados finales sombreados\]

Los cierres guardan su motivo en `close_reason`, `end_reason` o `cancel_reason`, y un paso sin registro nunca cuenta como superado.

## Cambios al modelo de datos

Estas decisiones agregan 4 tablas y cambian 16 respecto de los diagramas de la Entrega I; conviene aplicarlas en las primeras migraciones.

| Tabla | Cambio | Consulta |
| --- | --- | --- |
| `sessions` (nueva) | `user_id`, `jti` único, `expires_at`, `revoked_at` | C15, C16 |
| `push_tokens` (nueva) | `user_id` o `guest_session_id`, `token` único, `platform`, `last_seen_at` | C02 |
| `route_schedules` (nueva) | `route_id`, `day_of_week` (0–6), `start_time`, `end_time`; reemplaza los horarios de `routes` | C36 |
| `trip_deviations` (nueva) | `trip_id`, `started_at`, `ended_at`, `max_distance_m` | C78 |
| `users` | `alias_normalized` único; `auth_provider` sin APPLE | C11, C23 |
| `preferences` | Sin `share_activity`; `language` fijo en es; `notifications_by_type` agrupado por rol | C27–C29 |
| `verification_tokens` | Tipo ACCOUNT\_ACTIVATION; columnas `channel` (EMAIL o SMS) y `attempts` | C07, C12, C20 |
| `guest_sessions` | Sin `device_id`; agrega `expires_at` | C06 |
| `lines` | `status_reason`, `expected_resume_at`, `search_text` | C37, C38 |
| `routes` | `geometry` (polilínea), `distance_m`, `estimated_duration_s`, `geometry_status`; único por línea y sentido | C35, C68 |
| `stops` | `search_text` | C38 |
| `vehicles` | `link_code` único y regenerable | C45, C72 |
| `drivers` | `identifier` pasa a `rut` único | C72 |
| `shifts` | Estado NO\_REALIZADO; `start_delay_min`, `ended_early` | C62, C64 |
| `trips` | `route_geometry` copiada al iniciar; `end_reason`, `cancel_reason`, `start_delay_min`, `arrived_terminal_at` | C55, C62, C65 |
| `trip_stops` | `pass_status` (PENDIENTE, SUPERADO, SIN\_REGISTRO), `reviewed_by`, `reviewed_at` | C03 |
| `stop_requests` | Motivos de cierre de C52 e `idempotency_key` único | C50, C52 |
| `incidents` | `severity`, `photo_url`, `admin_note`, `resolved_at`, `passengers_notified_at` | C61, C73 |
| `notifications` | Tipos FAVORITE\_LINE\_REACTIVATED y TRIP\_CANCELLED; el usuario puede borrarlas | C81, C82 |
| `operation_settings` | `tolerance_minutes`, `stale_location_seconds`, `lost_location_seconds`, `stop_pass_radius_m`, `min_request_distance_m`, `link_max_distance_m` | C04, C46, C49, C51, C74 |

En la arquitectura (2.1), el proveedor externo queda solo con Google y se agregan OpenRouteService y Expo Push. En la secuencia (2.2), el `location:update` del conductor por Socket.IO pasa a ser `POST /driver/trips/:id/locations` en lotes.

## Para confirmar con el CEO

Ocho puntos cambian el alcance o interpretan una respuesta oficial. Se pueden enviar en un solo correo como propuestas, para que responda sí o no a cada una.

1. **C41.** Dejar el tiempo estimado de llegada fuera de esta etapa.
2. **C46.** Pedir la ubicación del pasajero al vincularse y rechazarlo si está a más de 200 m del vehículo.
3. **C48.** Permitir cancelar una solicitud solo mientras está ENVIADA, antes de pasar a «Próxima».
4. **C59.** Que solo el admin devuelva a operativo un vehículo fuera de servicio o en mantenimiento.
5. **C60.** Si el vehículo queda fuera de servicio en un viaje, finalizarlo y que el admin reasigne o cancele el resto del turno.
6. **C61.** Que «notificar al conductor» signifique avisar a los conductores con viajes en el mismo recorrido.
7. **C68.** No contemplar recorridos circulares en esta etapa.
8. **C79.** Mostrar la ubicación del conductor solo durante un viaje en curso.

## Fuentes

Las respuestas oficiales vienen del correo del CEO (consultas prioritarias) y de la respuesta del correo 2 (C06 y C09 a C32). Las decisiones técnicas se apoyan en:

- [OpenRouteService: planes y límites diarios](https://openrouteservice.org/plans/)
- [OpenRouteService: restricciones de la API](https://openrouteservice.org/restrictions/)
- [Expo: expo-notifications y el push en Expo Go](https://docs.expo.dev/versions/latest/sdk/notifications/)
- [Expo: envío con Expo Push Service](https://docs.expo.dev/push-notifications/sending-notifications/)


## Confirmacion del CEO

Tiempo estimado de llegada (C41). La introducción del ERS menciona reducir la incertidumbre de espera, pero ningún requerimiento pide mostrar cuánto falta para que llegue un vehículo. Proponemos dejarlo fuera de esta etapa.

- Me parece, lo dejamos fuera de esta etapa.

Ubicación del pasajero al vincularse (C46). Para evitar que alguien se vincule a un vehículo con una foto del QR, proponemos pedir la ubicación del pasajero al vincularse y rechazar la vinculación si está a más de 200 m del vehículo.

- No. Mantengan la vinculación por QR o código manual, verificando que haya un viaje en curso. La ubicación del pasajero puede quedar como mejora futura.

Cancelar una solicitud de parada (C48). Entendemos que el pasajero puede cancelar su solicitud solo mientras está en estado «Enviada», es decir, antes de que el destino pase a ser el siguiente paradero («Próxima»). Para cambiar el destino, cancela y crea una nueva. ¿Es correcta esta interpretación?

- Me parece, esa interpretación es correcta.


Estado de un vehículo fuera de servicio (C59). Proponemos que el conductor pueda reportar un vehículo como operativo, con observaciones o fuera de servicio, pero que solo el administrador lo devuelva a operativo desde «fuera de servicio» o «en mantenimiento».

- Me parece.

Vehículo fuera de servicio durante un viaje (C60). Si el vehículo queda fuera de servicio con un viaje en curso, proponemos finalizar el viaje con ese motivo, avisar a los pasajeros con solicitud y notificar al administrador, quien reasigna otro vehículo o cancela el resto del turno.

- Me parece.


A quién se notifica una incidencia (C61). Usted indicó que la incidencia debe notificarse inmediatamente al conductor, pero es el propio conductor quien la reporta. Interpretamos que se debe avisar de inmediato a los conductores con viajes en el mismo recorrido y luego al administrador. ¿Es correcto?

- No del todo. El conductor avisa inmediatamente al administrador, y el administrador lo escala para notificar también a los otros conductores cuando la incidencia afecte al recorrido.

Recorridos circulares (C68). Proponemos que cada línea tenga hasta dos recorridos (ida y vuelta) y no contemplar recorridos circulares, en los que un paradero se repite, en esta etapa.


- Si, dejemoslo establecido así.

Ubicación del conductor (C79). Proponemos mostrar la ubicación del conductor en el mapa solo durante un viaje en curso, y no registrarla fuera de él.

- Sería lo ideal, así que perfecto.


