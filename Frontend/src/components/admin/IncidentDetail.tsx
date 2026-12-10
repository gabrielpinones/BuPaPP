import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { Button, TextField } from '@/components/ui';
import { Radius, Spacing, Type } from '@/constants/theme';
import { useAuthImageState } from '@/hooks/use-auth-image';
import { useTheme } from '@/hooks/use-theme';
import type { AdminIncident } from '@/services/admin/incidents';

import { dayTime } from './labels';
import { incidentActions, incidentTimeline, noteError } from './incidentRules';

export interface IncidentDetailProps {
  incident: AdminIncident;
  busy: boolean;
  onReview: (note: string) => void;
  onResolve: (note: string) => void;
  onNotifyDrivers: () => void;
  onNotifyPassengers: () => void;
}

function IncidentPhoto({ photoUrl }: { photoUrl: string }) {
  const theme = useTheme();
  const { source, failed } = useAuthImageState(photoUrl);
  // En nativo la descarga la hace Image: el error llega por onError y no por el hook.
  const [brokenUri, setBrokenUri] = useState<string | null>(null);
  const broken = source?.uri !== undefined && brokenUri === source.uri;
  if (failed || broken) {
    return <Text style={[Type.caption, { color: theme.text }]}>No se pudo cargar la foto.</Text>;
  }
  if (!source) {
    return <Text style={[Type.caption, { color: theme.text }]}>Cargando foto…</Text>;
  }
  return (
    <Image
      source={source}
      accessibilityLabel="Foto de la incidencia"
      resizeMode="contain"
      onError={() => setBrokenUri(source.uri ?? null)}
      style={[styles.photo, { borderRadius: Radius.md }]}
    />
  );
}

export function IncidentDetail({
  incident,
  busy,
  onReview,
  onResolve,
  onNotifyDrivers,
  onNotifyPassengers,
}: IncidentDetailProps) {
  const theme = useTheme();
  const [note, setNote] = useState(incident.adminNote ?? '');
  const [submitted, setSubmitted] = useState(false);

  const actions = incidentActions(incident);
  const editable = actions.includes('review') || actions.includes('resolve');
  const error = submitted ? noteError(note) : null;

  const withNote = (send: (text: string) => void) => {
    setSubmitted(true);
    if (noteError(note)) return;
    send(note);
  };

  return (
    <View style={styles.wrapper}>
      <Text style={[Type.body, { color: theme.text }]}>{incident.description}</Text>
      <Text style={[Type.caption, { color: theme.text }]}>
        {`Conductor: ${incident.driverName ?? 'sin nombre'}`}
      </Text>
      <Text style={[Type.caption, { color: theme.text }]}>
        {`Vehículo ${incident.vehicleIdentifier ?? `#${incident.vehicleId}`}`}
      </Text>
      <Text style={[Type.caption, { color: theme.text }]}>
        {incident.tripId !== null ? `Línea ${incident.lineCode}` : 'Sin viaje asociado'}
      </Text>
      {incidentTimeline(incident, dayTime).map((line) => (
        <Text key={line} style={[Type.caption, { color: theme.text }]}>
          {line}
        </Text>
      ))}

      {incident.photoUrl ? <IncidentPhoto photoUrl={incident.photoUrl} /> : null}

      {editable ? (
        <TextField
          label="Nota para el registro"
          help="Opcional. Queda en el historial de la incidencia."
          multiline
          value={note}
          onChangeText={setNote}
          error={error ?? undefined}
        />
      ) : incident.adminNote ? (
        <Text style={[Type.body, { color: theme.text }]}>{`Nota: ${incident.adminNote}`}</Text>
      ) : null}

      {actions.includes('review') && (
        <Button
          label="Marcar revisada"
          variant="secondary"
          disabled={busy}
          onPress={() => withNote(onReview)}
        />
      )}
      {actions.includes('resolve') && (
        <Button
          label="Resolver"
          variant="secondary"
          disabled={busy}
          onPress={() => withNote(onResolve)}
        />
      )}
      {actions.includes('notifyDrivers') && (
        <Button
          label="Avisar a conductores del recorrido"
          variant="secondary"
          disabled={busy}
          onPress={onNotifyDrivers}
        />
      )}
      {actions.includes('notifyPassengers') && (
        <Button
          label="Avisar a pasajeros"
          variant="secondary"
          disabled={busy}
          onPress={onNotifyPassengers}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.two },
  photo: { width: '100%', maxWidth: 360, aspectRatio: 4 / 3 },
});
