import { StyleSheet, Text, View } from 'react-native';

export interface LiveRegionProps {
  message: string;
}

/** Texto invisible que el lector de pantalla anuncia al cambiar. */
export function LiveRegion({ message }: LiveRegionProps) {
  return (
    <View role="status" accessibilityLiveRegion="polite" style={styles.srOnly}>
      <Text>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  srOnly: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    opacity: 0,
  },
});
