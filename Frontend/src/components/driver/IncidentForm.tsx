import { Image, StyleSheet, View } from 'react-native';

import { Button, TextField } from '@/components/ui';
import { Border, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { ChoiceChip } from './ChoiceChip';
import type { IncidentDraft, IncidentSeverity, IncidentType } from './driverRules';

const TYPE_LABEL: Record<IncidentType, string> = { VEHICLE: 'Vehículo', ROUTE: 'Recorrido' };
const SEVERITY_LABEL: Record<IncidentSeverity, string> = { LOW: 'Baja', MEDIUM: 'Media', HIGH: 'Alta' };

export interface IncidentFormProps {
  draft: IncidentDraft;
  onChange: (draft: IncidentDraft) => void;
  onPickPhoto: () => void;
  onSubmit: () => void;
  busy: boolean;
}

export function IncidentForm({ draft, onChange, onPickPhoto, onSubmit, busy }: IncidentFormProps) {
  const theme = useTheme();

  return (
    <>
      <View role="radiogroup" style={styles.chips}>
        {(Object.keys(TYPE_LABEL) as IncidentType[]).map((t) => (
          <ChoiceChip
            key={t}
            label={TYPE_LABEL[t]}
            selected={draft.type === t}
            onPress={() => onChange({ ...draft, type: t })}
          />
        ))}
      </View>
      <View role="radiogroup" style={styles.chips}>
        {(Object.keys(SEVERITY_LABEL) as IncidentSeverity[]).map((s) => (
          <ChoiceChip
            key={s}
            label={`Gravedad ${SEVERITY_LABEL[s]}`}
            selected={draft.severity === s}
            onPress={() => onChange({ ...draft, severity: s })}
          />
        ))}
      </View>
      <TextField
        label="Describe la incidencia"
        value={draft.description}
        onChangeText={(description) => onChange({ ...draft, description })}
        multiline
        textAlignVertical="top"
      />
      {draft.photo ? (
        <View style={styles.photoRow}>
          <Image
            source={{ uri: draft.photo.uri }}
            style={[styles.photo, { borderColor: theme.border }]}
            resizeMode="cover"
            accessibilityLabel="Vista previa de la foto de incidencia"
          />
          <Button
            variant="secondary"
            label="Quitar foto"
            fullWidth={false}
            disabled={busy}
            onPress={() => onChange({ ...draft, photo: null })}
          />
        </View>
      ) : (
        <Button variant="secondary" label="Adjuntar foto (opcional)" disabled={busy} onPress={onPickPhoto} />
      )}
      <Button variant="secondary" label="Enviar al administrador" disabled={busy} onPress={onSubmit} />
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + Spacing.one },
  photo: { width: 64, height: 64, borderRadius: Radius.sm, borderWidth: Border.thin },
});
