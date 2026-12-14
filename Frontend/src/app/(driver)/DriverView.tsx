import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View, type Pressable } from 'react-native';

import { ApiError } from '@/services/api';
import MapPanelLayout from '@/components/MapPanelLayout';
import {
  findNextTrip,
  findTripInProgress,
  IncidentForm,
  INITIAL_INCIDENT,
  isNoteValid,
  needsNote,
  resolveStatus,
  SectionCard,
  SectionLabel,
  ShiftCard,
  ShiftSummary,
  StatusPicker,
  statusOptions,
  TripControls,
  type IncidentDraft,
} from '@/components/driver';
import { GpsStatus } from '@/components/driver/GpsStatus';
import { RecentShiftsCard } from '@/components/driver/RecentShiftsCard';
import { StopAlertsCard } from '@/components/driver/StopAlertsCard';
import { useDriverPush } from '@/components/driver/use-driver-push';
import { useTripGps } from '@/components/driver/use-trip-gps';
import { Banner, BANNER_ICONS, Button } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useSignOut } from '@/hooks/use-sign-out';
import { useTheme } from '@/hooks/use-theme';
import { focusNode } from '@/lib/a11y';
import { useSession } from '@/services/session';

import {
  finishShift,
  finishTrip,
  getCurrentShift,
  reportIncident,
  setVehicleStatus,
  startShift,
  startTrip,
  type Shift,
  type Trip,
  type VehicleStatus,
} from '@/services/driverService';

type Notice = { variant: 'error' | 'success'; text: string };
type FocusTargetKey = 'noShifts' | 'startShift' | 'finishTrip' | 'startTrip' | 'finishShift';

const errorText = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Ocurrió un error inesperado. Inténtalo de nuevo.';

const failure = (text: string): Notice => ({ variant: 'error', text });

function focusTargetKey(
  shift: Shift | null,
  tripInProgress: Trip | undefined,
  nextTrip: Trip | undefined,
): FocusTargetKey | null {
  if (!shift) return 'noShifts';
  if (shift.status === 'SCHEDULED') return 'startShift';
  if (shift.status !== 'IN_PROGRESS') return null;
  if (tripInProgress) return 'finishTrip';
  if (nextTrip) return 'startTrip';
  return 'finishShift';
}

export default function DriverView() {
  const router = useRouter();
  const { user } = useSession();
  const confirmSignOut = useSignOut();
  const theme = useTheme();
  useDriverPush();

  const [shift, setShift] = useState<Shift | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [draftStatus, setDraftStatus] = useState<VehicleStatus>('OPERATIONAL');
  const [statusNote, setStatusNote] = useState('');
  const [endNote, setEndNote] = useState('');
  const [incident, setIncident] = useState<IncidentDraft>(INITIAL_INCIDENT);
  const [finishedShifts, setFinishedShifts] = useState(0);

  const startTripRef = useRef<ComponentRef<typeof Pressable>>(null);
  const finishTripRef = useRef<ComponentRef<typeof Pressable>>(null);
  const finishShiftRef = useRef<ComponentRef<typeof Pressable>>(null);
  const pendingFocusRef = useRef<{ from: FocusTargetKey | null } | null>(null);
  const startShiftRef = useRef<ComponentRef<typeof Pressable>>(null);
  const noShiftsHeadingRef = useRef<ComponentRef<typeof Text>>(null);

  // Lee el turno. `isActive` evita escribir en la vista si se desmontó antes de la respuesta.
  const load = useCallback(
    (isActive: () => boolean = () => true) =>
      getCurrentShift()
        .then((data) => {
          if (isActive()) setShift(data);
        })
        .catch((e) => {
          if (isActive()) setNotice(failure(errorText(e)));
        })
        .finally(() => {
          if (isActive()) setLoading(false);
        }),
    [],
  );

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  const trips = shift?.trips ?? [];
  const tripInProgress = findTripInProgress(trips);
  const gps = useTripGps(tripInProgress?.id ?? null);
  const nextTrip = findNextTrip(trips);
  const options = statusOptions(shift?.status);
  const selected = resolveStatus(options, draftStatus);
  const noteOk = isNoteValid(selected, statusNote);

  useEffect(() => {
    if (busy || !pendingFocusRef.current) return;
    const { from } = pendingFocusRef.current;
    pendingFocusRef.current = null;
    const next = focusTargetKey(shift, tripInProgress, nextTrip);
    if (!next || next === from) return;
    switch (next) {
      case 'startTrip':
        focusNode(startTripRef.current);
        break;
      case 'finishTrip':
        focusNode(finishTripRef.current);
        break;
      case 'finishShift':
        focusNode(finishShiftRef.current);
        break;
      case 'startShift':
        focusNode(startShiftRef.current);
        break;
      case 'noShifts':
        focusNode(noShiftsHeadingRef.current);
        break;
    }
  }, [busy, nextTrip, shift, tripInProgress]);

  // Ejecuta una acción del backend y vuelve a leer el turno.
  const run = async (
    action: () => Promise<unknown>,
    ok?: string,
    options?: { moveFocus?: boolean },
  ) => {
    pendingFocusRef.current = options?.moveFocus
      ? { from: focusTargetKey(shift, tripInProgress, nextTrip) }
      : null;
    setBusy(true);
    setNotice(null);
    try {
      await action();
      await load();
      if (ok) setNotice({ variant: 'success', text: ok });
    } catch (e) {
      setNotice(failure(errorText(e)));
    } finally {
      setBusy(false);
    }
  };

  const handleStartShift = () => {
    if (!shift) return;
    if (!noteOk) return setNotice(failure('Describe el problema (mínimo 10 caracteres).'));
    void run(
      () => startShift(shift.id, selected, needsNote(selected) ? statusNote.trim() : undefined),
      'Turno iniciado.',
      { moveFocus: true },
    );
  };

  const handleSaveStatus = () => {
    if (!shift) return;
    if (!noteOk) return setNotice(failure('Describe el problema (mínimo 10 caracteres).'));
    void run(() => setVehicleStatus(shift.id, selected, statusNote.trim()), 'Estado registrado.');
  };

  const handlePickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setNotice(failure('Se necesita permiso para acceder a tus fotos.'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });
    if (result.canceled || result.assets.length === 0) return;
    const asset = result.assets[0];
    const photo = {
      uri: asset.uri,
      mimeType: asset.mimeType ?? null,
      fileName: asset.fileName ?? null,
    };
    setIncident((d) => ({ ...d, photo }));
  };

  const handleIncident = () => {
    if (!incident.description.trim()) return setNotice(failure('Escribe la descripción de la incidencia.'));
    void run(async () => {
      await reportIncident({
        type: incident.type,
        severity: incident.severity,
        description: incident.description.trim(),
        photo: incident.photo ?? undefined,
      });
      setIncident((d) => ({ ...d, description: '', photo: null }));
    }, 'Incidencia enviada al administrador.');
  };

  const statusPicker = (label: string) => (
    <StatusPicker
      label={label}
      options={options}
      selected={selected}
      onSelect={setDraftStatus}
      note={statusNote}
      onChangeNote={setStatusNote}
    />
  );

  const muted = [Type.body, { color: theme.textSecondary }];

  return (
    <MapPanelLayout
      title={`Bienvenido, ${user?.name ?? ''}`}
      onProfile={() => router.push('/profile')}
      summary={<ShiftSummary shift={shift} loading={loading} tripInProgress={tripInProgress} />}
    >
      <View style={styles.container}>
        {notice && <Banner variant={notice.variant} icon={BANNER_ICONS[notice.variant]} title={notice.text} />}

        {loading && <Text style={muted}>Cargando turno…</Text>}

        {!loading && !shift && (
          <SectionCard title="Sin turnos" headingRef={noShiftsHeadingRef}>
            <Text style={muted}>No tienes turnos asignados por el administrador.</Text>
          </SectionCard>
        )}

        {shift && (
          <>
            <ShiftCard shift={shift}>
              {shift.status === 'SCHEDULED' && (
                <>
                  <SectionLabel>Estado en que recibes el vehículo</SectionLabel>
                  {statusPicker('Estado en que recibes el vehículo')}
                  <Button
                    ref={startShiftRef}
                    label="Iniciar turno"
                    disabled={busy}
                    onPress={handleStartShift}
                  />
                </>
              )}

              {shift.status === 'IN_PROGRESS' && (
                <TripControls
                  tripInProgress={tripInProgress}
                  nextTrip={nextTrip}
                  busy={busy}
                  endNote={endNote}
                  onChangeEndNote={setEndNote}
                  startTripRef={startTripRef}
                  finishTripRef={finishTripRef}
                  finishShiftRef={finishShiftRef}
                  onStartTrip={() =>
                    nextTrip &&
                    void run(() => startTrip(nextTrip.id), 'Viaje iniciado.', { moveFocus: true })
                  }
                  onFinishTrip={() =>
                    tripInProgress &&
                    void run(
                      () => finishTrip(tripInProgress.id, endNote.trim() || undefined),
                      'Viaje finalizado.',
                      { moveFocus: true },
                    )
                  }
                  onFinishShift={() =>
                    void run(
                      async () => {
                        await finishShift(shift.id);
                        setFinishedShifts((n) => n + 1);
                      },
                      'Turno finalizado.',
                      { moveFocus: true },
                    )
                  }
                />
              )}
              {tripInProgress && <GpsStatus state={gps} onRetryPermission={gps.retryPermission} />}
            </ShiftCard>

            {/* VEH-02 */}
            <StopAlertsCard tripId={tripInProgress?.id ?? null} />

            {shift.status === 'IN_PROGRESS' && (
              <>
                <SectionCard title="Estado del vehículo">
                  {statusPicker('Estado del vehículo')}
                  <Button label="Guardar estado" disabled={busy} onPress={handleSaveStatus} />
                </SectionCard>

                <SectionCard title="Reportar incidencia">
                  <IncidentForm
                    draft={incident}
                    onChange={setIncident}
                    onPickPhoto={() => void handlePickPhoto()}
                    onSubmit={handleIncident}
                    busy={busy}
                  />
                </SectionCard>
              </>
            )}
          </>
        )}
        {/* C63: la justificación del atraso se edita hasta 24 h después del término. */}
        <RecentShiftsCard refreshKey={finishedShifts} />
        <Button variant="secondary" label="Cerrar sesión" onPress={confirmSignOut} />
      </View>
    </MapPanelLayout>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 460, alignSelf: 'center', gap: Spacing.three },
});
