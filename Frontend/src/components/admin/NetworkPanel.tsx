import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ChoiceChip } from '@/components/driver/ChoiceChip';
import { Spacing } from '@/constants/theme';
import { listAdminLines, listAdminStops } from '@/services/admin/network';

import { NetworkLines } from './NetworkLines';
import { NetworkStops } from './NetworkStops';
import { useReloadable } from './use-panel-action';

type Tab = 'lines' | 'stops';

export default function NetworkPanel() {
  const [tab, setTab] = useState<Tab>('lines');
  // Las dos listas viven aquí: el editor de recorridos necesita los paraderos.
  const lines = useReloadable(listAdminLines);
  const stops = useReloadable(listAdminStops);

  return (
    <View style={styles.wrapper}>
      <View role="radiogroup" accessibilityLabel="Mostrar" style={styles.tabs}>
        <ChoiceChip label="Líneas" selected={tab === 'lines'} onPress={() => setTab('lines')} />
        <ChoiceChip label="Paraderos" selected={tab === 'stops'} onPress={() => setTab('stops')} />
      </View>
      {tab === 'lines' ? <NetworkLines lines={lines} stops={stops} /> : <NetworkStops stops={stops} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.three },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
