import { getMetrics, getOperationSettings } from '@/services/admin';

import { Async, Row, useLoad } from './async';
import { pct } from './labels';

const loadSettingsPanel = () => Promise.all([getMetrics(), getOperationSettings()]);

export default function SettingsPanel() {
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
