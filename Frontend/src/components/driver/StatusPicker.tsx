import { StyleSheet, View } from 'react-native';

import { TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { VehicleStatus } from '@/services/driverService';

import { ChoiceChip } from './ChoiceChip';
import { needsNote, STATUS_LABEL } from './driverRules';

export interface StatusPickerProps {
  /** Nombre accesible del grupo: el mismo título visible que lo encabeza. */
  label: string;
  options: VehicleStatus[];
  selected: VehicleStatus;
  onSelect: (status: VehicleStatus) => void;
  note: string;
  onChangeNote: (note: string) => void;
}

/** Estado del vehículo y, si no es operativo, la descripción del problema. */
export function StatusPicker({ label, options, selected, onSelect, note, onChangeNote }: StatusPickerProps) {
  return (
    <>
      <View role="radiogroup" accessibilityLabel={label} style={styles.group}>
        {options.map((s) => (
          <ChoiceChip key={s} label={STATUS_LABEL[s]} selected={selected === s} onPress={() => onSelect(s)} />
        ))}
      </View>
      {needsNote(selected) && (
        <TextField
          label="Describe el problema (mín. 10 caracteres)"
          value={note}
          onChangeText={onChangeNote}
          multiline
          textAlignVertical="top"
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
});
