import { useEffect, useRef } from 'react';
import { Platform, Vibration } from 'react-native';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';

import { shouldChime, type StopToAnnounce } from './stopAlerts';

const STOP_ALERT_SOUND = require('../../../assets/sounds/stop-alert.wav');
const VIBRATION_DURATION_MS = 200;

/** Reproduce un aviso sonoro y vibra en primer plano cuando llega una alerta nueva o sube su contador. */
export function useStopAlertSound(stops: StopToAnnounce[]): void {
  const player = useAudioPlayer(STOP_ALERT_SOUND);
  const prevStopsRef = useRef<StopToAnnounce[]>(stops);

  useEffect(() => {
    void (async () => {
      try {
        await setAudioModeAsync({ playsInSilentMode: true });
      } catch {
        // En web puede fallar porque el navegador no permite configurar el modo de audio.
      }
    })();
  }, []);

  useEffect(() => {
    const prev = prevStopsRef.current;
    prevStopsRef.current = stops;
    if (!shouldChime(prev, stops)) return;

    if (Platform.OS === 'android' || Platform.OS === 'ios') {
      Vibration.vibrate(VIBRATION_DURATION_MS);
    }

    // Si el reproductor ya se liberó al desmontar, el error se ignora igual que el autoplay bloqueado.
    player
      .seekTo(0)
      .then(() => player.play())
      .catch(() => {});
  }, [player, stops]);
}
