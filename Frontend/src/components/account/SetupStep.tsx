import { Check, Copy, ExternalLink } from 'lucide-react-native';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { Button, Card, CodeField } from '@/components/ui';
import { Fonts, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { QrSection } from './QrSection';

// «ABCDEFGHIJKLMNOP...» → «ABCD EFGH IJKL MNOP» en dos líneas de cuatro grupos.
function groupSecret(secret: string) {
  const groups = secret.replace(/\s/g, '').match(/.{1,4}/g) ?? [];
  const lines: string[] = [];
  for (let index = 0; index < groups.length; index += 4) lines.push(groups.slice(index, index + 4).join(' '));
  return lines.join('\n');
}

export interface SetupStepProps {
  secret: string;
  keyUri: string;
  copied: boolean;
  code: string;
  codeError?: string;
  busy: boolean;
  onOpenApp: () => void;
  onCopySecret: () => void;
  onCodeChange: (value: string) => void;
  onConfirm: (code: string) => void;
  onCancel: () => void;
}

/** Alta de la verificación en dos pasos: agregar la clave a la app de autenticación y confirmar su código. */
export function SetupStep({
  secret,
  keyUri,
  copied,
  code,
  codeError,
  busy,
  onOpenApp,
  onCopySecret,
  onCodeChange,
  onConfirm,
  onCancel,
}: SetupStepProps) {
  const theme = useTheme();

  return (
    <View style={styles.block}>
      <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
        Paso 1: agrega VoyBus a tu app de autenticación
      </Text>
      {Platform.OS === 'web' ? null : (
        <Button label="Abrir en mi app de autenticación" icon={ExternalLink} onPress={onOpenApp} />
      )}
      <Text style={[Type.body, { color: theme.text }]}>
        {Platform.OS === 'web' ? 'Ingresa' : 'Si no se abre, ingresa'} esta clave a mano en tu app.
        Elige «Ingresar clave de configuración» y el tipo «Basada en tiempo».
      </Text>
      <Card>
        <Text style={[Type.label, { color: theme.textSecondary }]}>Clave de configuración</Text>
        <Text selectable style={[Type.heading, styles.secret, { color: theme.text }]}>
          {groupSecret(secret)}
        </Text>
      </Card>
      <Button
        variant="secondary"
        label={copied ? 'Clave copiada' : 'Copiar clave'}
        icon={copied ? Check : Copy}
        onPress={onCopySecret}
      />
      <QrSection keyUri={keyUri} />
      <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
        Paso 2: escribe el código que muestra la app
      </Text>
      <CodeField
        label="Código de 6 dígitos"
        value={code}
        onChangeText={onCodeChange}
        onComplete={onConfirm}
        error={codeError}
        disabled={busy}
      />
      <Button
        label="Activar verificación"
        loading={busy}
        loadingLabel="Activando…"
        onPress={() => onConfirm(code)}
      />
      <Button label="Cancelar" variant="text" disabled={busy} onPress={onCancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: Spacing.three },
  secret: { fontFamily: Fonts.mono, letterSpacing: 1 },
});
