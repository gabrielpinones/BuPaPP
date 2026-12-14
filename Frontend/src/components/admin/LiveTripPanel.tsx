import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, Card } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Empty, Row, Subtitle } from './async';
import { hhmm, INCIDENT_STATUS, INCIDENT_TYPE, SEVERITY, VEHICLE_STATUS } from './labels';
import { useLiveTrip } from './use-live-trip';

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function LiveTripPanel({ tripId, onClose }: { tripId: number; onClose: () => void }) {
  const theme = useTheme();
  const { data, error, ended, reload } = useLiveTrip(tripId);

  const close = <Button label="Cerrar" variant="secondary" onPress={onClose} />;

  if (ended) {
    return (
      <Card style={styles.card}>
        <Banner variant="stale" icon={BANNER_ICONS.stale} title="Este viaje ya terminó." />
        {close}
      </Card>
    );
  }

  if (!data) {
    return (
      <Card style={styles.card}>
        {error ? (
          <>
            <Banner variant="error" icon={BANNER_ICONS.error} title="No se pudo cargar" message={error} />
            <Button label="Reintentar" variant="secondary" onPress={reload} />
          </>
        ) : (
          <Text style={[Type.body, { color: theme.text }]}>Cargando…</Text>
        )}
        {close}
      </Card>
    );
  }

  const { vehicle, shift, trip } = data;
  const change = vehicle.lastStatusChange;
  const location =
    data.latitude === null || data.at === null
      ? 'Sin posición'
      : data.signalLost
        ? `Sin señal desde ${clock(data.at)}`
        : `Actualizado ${clock(data.at)}`;

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Text role="heading" style={[Type.bodyStrong, styles.title, { color: theme.text }]}>
          {`${vehicle.identifier} · Línea ${data.line.code}`}
        </Text>
        {close}
      </View>

      {error ? (
        <>
          <Banner variant="error" icon={BANNER_ICONS.error} title="No se pudo actualizar" message={error} />
          <Button label="Reintentar" variant="secondary" onPress={reload} />
        </>
      ) : null}

      <Subtitle text="Conductor" />
      <Row title={data.driver.name} lines={[`RUT ${data.driver.rut}`]} />

      <Subtitle text="Vehículo" />
      <Row
        title={vehicle.licensePlate}
        lines={[
          `Estado: ${VEHICLE_STATUS[vehicle.status] ?? vehicle.status}`,
          ...(change
            ? [
                `Último cambio: ${VEHICLE_STATUS[change.toStatus] ?? change.toStatus}, ${hhmm(change.changedAt)}` +
                  (change.reason ? `. ${change.reason}` : ''),
              ]
            : []),
        ]}
      />

      <Subtitle text="Turno y viaje" />
      <Row
        title={`Viaje ${trip.sequence}`}
        lines={[
          `Inicio previsto ${hhmm(trip.scheduledStart)}`,
          trip.actualStart ? `Inicio real ${hhmm(trip.actualStart)}` : 'Aún sin inicio real',
          ...(trip.startDelayMin !== null && trip.startDelayMin > 0
            ? [`Atraso de ${trip.startDelayMin} min`]
            : []),
          `Turno ${hhmm(shift.scheduledStart)} a ${hhmm(shift.scheduledEnd)}`,
        ]}
      />

      <Subtitle text="Ubicación" />
      <Empty text={location} />

      <Subtitle text="Paraderos pendientes" />
      {data.pendingStops.length === 0 ? (
        <Empty text="Sin solicitudes pendientes." />
      ) : (
        data.pendingStops.map((stop) => (
          <Row
            key={stop.stopId}
            title={`${stop.code} · ${stop.name}`}
            lines={[`${count(stop.openRequests, 'solicitud', 'solicitudes')}, ${count(stop.nextRequests, 'próxima', 'próximas')}`]}
          />
        ))
      )}

      <Subtitle text="Incidentes" />
      {data.incidents.length === 0 ? (
        <Empty text="Sin incidentes." />
      ) : (
        data.incidents.map((incident) => (
          <Row
            key={incident.id}
            title={`${INCIDENT_TYPE[incident.type] ?? incident.type} · ${SEVERITY[incident.severity] ?? incident.severity}`}
            lines={[
              `Estado: ${INCIDENT_STATUS[incident.status] ?? incident.status}`,
              incident.description,
              hhmm(incident.reportedAt),
            ]}
          />
        ))
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two, padding: Spacing.three },
  header: { gap: Spacing.two },
  title: { flexShrink: 1 },
});
