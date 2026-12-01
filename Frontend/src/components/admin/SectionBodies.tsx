import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS } from '@/components/ui';
import { Border, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  getMetrics,
  getOperationSettings,
  listDrivers,
  listIncidents,
  listLines,
  listShifts,
  listStops,
  listVehicles,
} from '@/services/adminOpsService';
import { ApiError } from '@/services/api';

// ---------- etiquetas en español ----------

const ACCOUNT_STATUS: Record<string, string> = { ACTIVE: 'Activa', DISABLED: 'Deshabilitada' };
const VEHICLE_STATUS: Record<string, string> = {
  OPERATIONAL: 'Operativo',
  OPERATIONAL_WITH_OBSERVATIONS: 'Con observaciones',
  MAINTENANCE: 'En mantenimiento',
  OUT_OF_SERVICE: 'Fuera de servicio',
};
const SHIFT_STATUS: Record<string, string> = {
  SCHEDULED: 'Programado',
  IN_PROGRESS: 'En curso',
  FINISHED: 'Finalizado',
  CANCELLED: 'Cancelado',
  NOT_PERFORMED: 'No realizado',
};
const INCIDENT_TYPE: Record<string, string> = { VEHICLE: 'Vehículo', ROUTE: 'Recorrido' };
const SEVERITY: Record<string, string> = { LOW: 'Baja', MEDIUM: 'Media', HIGH: 'Alta' };
const INCIDENT_STATUS: Record<string, string> = {
  OPEN: 'Abierta',
  REVIEWED: 'Revisada',
  RESOLVED: 'Resuelta',
};
const LINE_STATUS: Record<string, string> = { ACTIVE: 'Activa', SUSPENDED: 'Suspendida' };

const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
const dayTime = (iso: string) =>
  new Date(iso).toLocaleString('es-CL', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
const pct = (rate: number | null) => (rate === null ? '—' : `${Math.round(rate * 100)} %`);

// ---------- carga de datos ----------

type State<T> = { data: T | null; error: string | null };

function useLoad<T>(load: () => Promise<T>): State<T> {
  const [state, setState] = useState<State<T>>({ data: null, error: null });

  useEffect(() => {
    let active = true;
    load()
      .then((data) => {
        if (active) setState({ data, error: null });
      })
      .catch((e) => {
        if (active) {
          setState({
            data: null,
            error: e instanceof ApiError ? e.message : 'No se pudo cargar la información.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [load]);

  return state;
}

function Async<T>({ state, children }: { state: State<T>; children: (data: T) => ReactNode }) {
  const theme = useTheme();
  if (state.error) {
    return (
      <Banner
        variant="error"
        icon={BANNER_ICONS.error}
        title="No se pudo cargar"
        message={state.error}
      />
    );
  }
  if (!state.data) {
    return <Text style={[Type.body, { color: theme.text }]}>Cargando…</Text>;
  }
  return <>{children(state.data)}</>;
}

// ---------- piezas de presentación ----------

function Row({ title, lines }: { title: string; lines: string[] }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <Text style={[Type.bodyStrong, { color: theme.text }]}>{title}</Text>
      {lines.map((line, i) => (
        <Text key={i} style={[Type.caption, { color: theme.text }]}>
          {line}
        </Text>
      ))}
    </View>
  );
}

function Empty({ text }: { text: string }) {
  const theme = useTheme();
  return <Text style={[Type.body, { color: theme.text }]}>{text}</Text>;
}

function Subtitle({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <Text role="heading" style={[Type.label, styles.subtitle, { color: theme.text }]}>
      {text}
    </Text>
  );
}

// ---------- contenido de cada sección ----------

function DriversBody() {
  const state = useLoad(listDrivers);
  return (
    <Async state={state}>
      {(page) =>
        page.items.length === 0 ? (
          <Empty text="No hay conductores registrados." />
        ) : (
          page.items.map((d) => (
            <Row
              key={d.driverId}
              title={d.name}
              lines={[
                d.email,
                `RUT ${d.rut} · Cuenta ${(ACCOUNT_STATUS[d.accountStatus] ?? d.accountStatus).toLowerCase()}`,
                d.twoFactorEnabled
                  ? 'Verificación en dos pasos activa'
                  : 'Sin verificación en dos pasos',
              ]}
            />
          ))
        )
      }
    </Async>
  );
}

function VehiclesBody() {
  const state = useLoad(listVehicles);
  return (
    <Async state={state}>
      {(page) =>
        page.items.length === 0 ? (
          <Empty text="No hay vehículos registrados." />
        ) : (
          page.items.map((v) => (
            <Row
              key={v.id}
              title={`${v.identifier} · ${v.licensePlate}`}
              lines={[
                `${VEHICLE_STATUS[v.status] ?? v.status} · Capacidad ${v.capacity} pasajeros`,
                `Código de vínculo ${v.linkCode}${v.isEnabled ? '' : ' · Deshabilitado'}`,
              ]}
            />
          ))
        )
      }
    </Async>
  );
}

function ShiftsBody() {
  const state = useLoad(listShifts);
  return (
    <Async state={state}>
      {(page) =>
        page.items.length === 0 ? (
          <Empty text="No hay turnos registrados." />
        ) : (
          page.items.map((s) => (
            <Row
              key={s.id}
              title={`Turno ${s.id} · ${SHIFT_STATUS[s.status] ?? s.status}`}
              lines={[
                `Vehículo ${s.vehicle?.identifier ?? '—'} · ${dayTime(s.scheduledStart)} a ${hhmm(s.scheduledEnd)}`,
                ...s.trips.map(
                  (t) =>
                    `Viaje ${t.sequence} · ${hhmm(t.scheduledStart)} · ${SHIFT_STATUS[t.status] ?? t.status}`,
                ),
              ]}
            />
          ))
        )
      }
    </Async>
  );
}

function NetworkBody() {
  const lines = useLoad(listLines);
  const stops = useLoad(listStops);
  return (
    <>
      <Subtitle text="Líneas" />
      <Async state={lines}>
        {(items) =>
          items.length === 0 ? (
            <Empty text="No hay líneas registradas." />
          ) : (
            items.map((l) => (
              <Row
                key={l.id}
                title={l.name}
                lines={[
                  `Código ${l.code} · ${LINE_STATUS[l.status] ?? l.status}`,
                  ...(l.endpoints ? [`${l.endpoints.start.name} → ${l.endpoints.end.name}`] : []),
                  ...(l.statusReason ? [l.statusReason] : []),
                ]}
              />
            ))
          )
        }
      </Async>

      <Subtitle text="Paraderos" />
      <Async state={stops}>
        {(items) =>
          items.length === 0 ? (
            <Empty text="No hay paraderos registrados." />
          ) : (
            items.map((p) => (
              <Row
                key={p.id}
                title={`${p.code} · ${p.name}`}
                lines={[`${p.latitude.toFixed(4)}, ${p.longitude.toFixed(4)}`]}
              />
            ))
          )
        }
      </Async>
    </>
  );
}

function IncidentsBody() {
  const state = useLoad(listIncidents);
  return (
    <Async state={state}>
      {(page) =>
        page.items.length === 0 ? (
          <Empty text="No hay incidencias registradas." />
        ) : (
          page.items.map((i) => (
            <Row
              key={i.id}
              title={`${INCIDENT_TYPE[i.type] ?? i.type} · Gravedad ${(SEVERITY[i.severity] ?? i.severity).toLowerCase()}`}
              lines={[
                i.description,
                `${INCIDENT_STATUS[i.status] ?? i.status} · ${dayTime(i.reportedAt)}${i.lineCode ? ` · Línea ${i.lineCode}` : ''}`,
              ]}
            />
          ))
        )
      }
    </Async>
  );
}

const loadSettingsPanel = () => Promise.all([getMetrics(), getOperationSettings()]);

function SettingsBody() {
  const state = useLoad(loadSettingsPanel);
  return (
    <Async state={state}>
      {([m, s]) => (
        <>
          <Row
            title="Viajes"
            lines={[
              `Programados ${m.trips.planned} · Iniciados ${m.trips.started} · Finalizados ${m.trips.finished} · Cancelados ${m.trips.cancelled}`,
              `En curso ahora ${m.trips.activeNow} · Vehículos activos ${m.trips.vehiclesActive}`,
              `Puntualidad ${pct(m.trips.onTimeRate)} · Atraso promedio ${m.trips.averageStartDelayMin ?? '—'} min`,
            ]}
          />
          <Row
            title="Turnos"
            lines={[
              `Programados ${m.shifts.scheduled} · En curso ${m.shifts.inProgress} · Finalizados ${m.shifts.finished}`,
              `Cancelados ${m.shifts.cancelled} · No realizados ${m.shifts.notPerformed}`,
            ]}
          />
          <Row
            title="Incidencias"
            lines={[
              `Total ${m.incidents.total} · Abiertas ${m.incidents.byStatus.OPEN} · Revisadas ${m.incidents.byStatus.REVIEWED} · Resueltas ${m.incidents.byStatus.RESOLVED}`,
              `Paraderos sin registro pendientes ${m.unregisteredStopsPending} · Desvíos de ruta ${m.routeDeviations}`,
            ]}
          />
          <Row
            title="Parámetros de operación"
            lines={[
              `Tolerancia de atrasos ${s.toleranceMinutes} min`,
              `Ubicación atrasada desde ${s.staleLocationSeconds} s · perdida desde ${s.lostLocationSeconds} s`,
              `Radio de paso por paradero ${s.stopPassRadiusM} m · Distancia mínima de solicitud ${s.minRequestDistanceM} m`,
            ]}
          />
        </>
      )}
    </Async>
  );
}

export const SECTION_BODIES: Record<string, () => ReactElement> = {
  drivers: DriversBody,
  vehicles: VehiclesBody,
  shifts: ShiftsBody,
  network: NetworkBody,
  incidents: IncidentsBody,
  settings: SettingsBody,
};

const styles = StyleSheet.create({
  row: { gap: Spacing.one, borderTopWidth: Border.thin, paddingTop: Spacing.two, marginTop: Spacing.two },
  subtitle: { marginTop: Spacing.two },
});