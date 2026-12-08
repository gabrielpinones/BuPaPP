import type { ComponentRef, Ref } from 'react';
import { StyleSheet, Text, type Pressable } from 'react-native';

import { Button, TextField } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Trip } from '@/services/driverService';

export interface TripControlsProps {
  tripInProgress: Trip | undefined;
  nextTrip: Trip | undefined;
  busy: boolean;
  endNote: string;
  onChangeEndNote: (note: string) => void;
  onStartTrip: () => void;
  onFinishTrip: () => void;
  onFinishShift: () => void;
  startTripRef?: Ref<ComponentRef<typeof Pressable>>;
  finishTripRef?: Ref<ComponentRef<typeof Pressable>>;
  finishShiftRef?: Ref<ComponentRef<typeof Pressable>>;
}

/** Acciones del turno en curso: un viaje a la vez y el cierre del turno sin viaje abierto. */
export function TripControls({
  tripInProgress,
  nextTrip,
  busy,
  endNote,
  onChangeEndNote,
  onStartTrip,
  onFinishTrip,
  onFinishShift,
  startTripRef,
  finishTripRef,
  finishShiftRef,
}: TripControlsProps) {
  const theme = useTheme();

  return (
    <>
      <Text style={[Type.caption, styles.gps, { color: theme.textSecondary }]}>
        {tripInProgress
          ? 'Viaje en curso. El envío de ubicación GPS se conecta en un paso posterior.'
          : 'Sin viaje en curso.'}
      </Text>

      {tripInProgress ? (
        <>
          <TextField
            label="Motivo (obligatorio si terminas antes del último paradero)"
            value={endNote}
            onChangeText={onChangeEndNote}
            multiline
            textAlignVertical="top"
          />
          <Button
            ref={finishTripRef}
            variant="secondary"
            label="Finalizar viaje"
            disabled={busy}
            onPress={onFinishTrip}
          />
        </>
      ) : (
        <Button
          ref={startTripRef}
          label="Iniciar viaje"
          disabled={busy || !nextTrip}
          onPress={onStartTrip}
        />
      )}
      <Button
        ref={finishShiftRef}
        variant="secondary"
        label="Finalizar turno"
        disabled={busy || !!tripInProgress}
        onPress={onFinishShift}
      />
    </>
  );
}

const styles = StyleSheet.create({
  gps: { marginTop: Spacing.two },
});
