import { useState } from 'react';

import { Banner, BANNER_ICONS, Button } from '@/components/ui';
import { getMetrics } from '@/services/admin';
import { getSettings, updateOperationSettings } from '@/services/admin/settings';

import { Async, Row, useLoad } from './async';
import { dayTime, pct } from './labels';
import { SettingsForm } from './SettingsForm';
import { usePanelAction, useReloadable } from './use-panel-action';

export default function SettingsPanel() {
  const metrics = useLoad(getMetrics);
  const settings = useReloadable(getSettings);
  const [editing, setEditing] = useState(false);
  const { notice, busy, run } = usePanelAction();

  return (
    <>
      <Async state={metrics}>
        {(m) => (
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
          </>
        )}
      </Async>

      <Async state={settings}>
        {(s) => (
          <>
            {notice ? (
              <Banner
                variant={notice.kind}
                icon={notice.kind === 'error' ? BANNER_ICONS.error : BANNER_ICONS.success}
                title={notice.text}
              />
            ) : null}
            {editing ? (
              <SettingsForm
                current={s}
                busy={busy}
                onCancel={() => setEditing(false)}
                onSubmit={(changes) =>
                  run(
                    () => updateOperationSettings(changes),
                    'Parámetros guardados. Se aplican desde ahora; lo ya evaluado no cambia.',
                    (next) => {
                      settings.update(() => next);
                      setEditing(false);
                    },
                  )
                }
              />
            ) : (
              <>
                <Row
                  title="Parámetros de operación"
                  lines={[
                    `Tolerancia de atrasos ${s.toleranceMinutes} min`,
                    `Ubicación atrasada desde ${s.staleLocationSeconds} s · perdida desde ${s.lostLocationSeconds} s`,
                    `Radio de paso por paradero ${s.stopPassRadiusM} m (solo lectura) · Distancia mínima de solicitud ${s.minRequestDistanceM} m (solo lectura)`,
                    ...(s.updatedAt ? [`Actualizado el ${dayTime(s.updatedAt)}`] : []),
                  ]}
                />
                <Button
                  label="Editar parámetros"
                  variant="secondary"
                  onPress={() => setEditing(true)}
                />
              </>
            )}
          </>
        )}
      </Async>
    </>
  );
}
