import { useRef, useState } from 'react';

import { Banner, BANNER_ICONS, Button } from '@/components/ui';
import { getMetrics } from '@/services/admin';
import { getSettings, updateOperationSettings, type SettingsField } from '@/services/admin/settings';
import { ApiError } from '@/services/api';

import { Async, Row } from './async';
import { dayTime, pct } from './labels';
import { SettingsForm } from './SettingsForm';
import { serverFieldErrors } from './settingsRules';
import { usePanelAction, useReloadable } from './use-panel-action';

export default function SettingsPanel() {
  const metrics = useReloadable(getMetrics);
  const settings = useReloadable(getSettings);
  const [editing, setEditing] = useState(false);
  const [serverErrors, setServerErrors] = useState<Partial<Record<SettingsField, string>>>();
  const refocusEdit = useRef(false);
  const { notice, busy, run } = usePanelAction();

  const closeForm = () => {
    refocusEdit.current = true;
    setServerErrors(undefined);
    setEditing(false);
  };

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
              // Se remonta si llegan ajustes más nuevos que los que se mostraban al abrir.
              <SettingsForm
                key={s.updatedAt ?? 'sin-fecha'}
                current={s}
                busy={busy}
                serverErrors={serverErrors}
                onCancel={closeForm}
                onSubmit={(changes) => {
                  // La puntualidad se calcula con la tolerancia vigente sobre todo el histórico.
                  const toleranceChanged = changes.toleranceMinutes !== undefined;
                  void run(
                    () => updateOperationSettings(changes),
                    toleranceChanged
                      ? 'Parámetros guardados. La puntualidad se recalculó con la tolerancia nueva.'
                      : 'Parámetros guardados.',
                    (next) => {
                      settings.update(() => next);
                      closeForm();
                      if (toleranceChanged) metrics.reload();
                    },
                    (e) => {
                      if (e instanceof ApiError && e.status === 400) {
                        setServerErrors(serverFieldErrors(e.details));
                      }
                      settings.reload();
                      return false;
                    },
                  );
                }}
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
                  ref={(node) => {
                    if (node && refocusEdit.current) {
                      refocusEdit.current = false;
                      node.focus();
                    }
                  }}
                  label="Editar parámetros"
                  variant="secondary"
                  onPress={() => {
                    setServerErrors(undefined);
                    settings.reload();
                    setEditing(true);
                  }}
                />
              </>
            )}
          </>
        )}
      </Async>
    </>
  );
}
