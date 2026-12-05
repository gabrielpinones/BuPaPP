import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { Bus, Keyboard, ScanLine, type LucideIcon } from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ACCOUNT_MAX_WIDTH } from '@/components/account/AccountScreen';
import {
  describeLinkLookupError,
  describeUnlinkError,
  isApiCode,
  normalizeLinkCodeInput,
} from '@/components/passenger/errors';
import { LinkPreviewCard } from '@/components/passenger/LinkPreviewCard';
import { QrScannerView } from '@/components/passenger/QrScannerView';
import {
  activateLinkedTrip,
  adoptExistingLink,
  getActiveTripId,
  unlinkConflictingLink,
} from '@/components/passenger/use-active-trip';
import { useLinkPreview, type EntryMode } from '@/components/passenger/use-link-preview';
import {
  BANNER_ICONS,
  Banner,
  Button,
  ConfirmDialog,
  ScreenHeader,
  TabButton,
  TextField,
} from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  createLink,
  extractLinkCode,
  isLinkOnTrip,
  resolveExistingActiveLinkId,
} from '@/services/linksService';
import { useSession } from '@/services/session';

export default function VincularBusScreen() {
  const params = useLocalSearchParams<{ codigo?: string | string[] }>();
  const rawCodigo = Array.isArray(params.codigo) ? params.codigo[0] : params.codigo;
  const urlCode = typeof rawCodigo === 'string' ? extractLinkCode(rawCodigo) : null;

  // Si cambia el código de la URL, el formulario empieza de cero.
  return <VincularBusForm key={urlCode ?? ''} urlCode={urlCode} />;
}

function VincularBusForm({ urlCode }: { urlCode: string | null }) {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { status } = useSession();

  const [mode, setMode] = useState<EntryMode>(
    Platform.OS === 'web' || Boolean(urlCode) ? 'code' : 'qr',
  );
  const [codeInput, setCodeInput] = useState(urlCode ?? '');
  const [touched, setTouched] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const [linking, setLinking] = useState(false);
  const [conflictLinkId, setConflictLinkId] = useState<number | null>(null);
  const [replacingLink, setReplacingLink] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);

  const scanLockRef = useRef(false);
  const linkingRef = useRef(false);

  const {
    preview,
    previewCode,
    previewLoading,
    linkMethod,
    serverFieldError,
    bannerError,
    setServerFieldError,
    setBannerError,
    lookup,
    cancelLookup,
    clearPreview,
  } = useLinkPreview(urlCode);

  const normalizedCode = normalizeLinkCodeInput(codeInput);

  const formatFieldError =
    !normalizedCode && ((touched && codeInput.trim().length > 0) || submitAttempted)
      ? 'Escribe un código válido, por ejemplo VB-001.'
      : null;
  const activeFieldError = serverFieldError ?? formatFieldError;

  const handleClose = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/viaje');
    }
  };

  const switchMode = (nextMode: EntryMode) => {
    if (nextMode === mode) return;
    scanLockRef.current = false;
    setMode(nextMode);
    setBannerError(null);
    if (nextMode === 'qr') {
      clearPreview();
      cancelLookup();
    }
  };

  const handleSearchSubmit = () => {
    setSubmitAttempted(true);
    if (!normalizedCode || previewLoading || linking) return;
    void lookup(normalizedCode, 'CODE', 'code');
  };

  const handleQrScanned = (rawValue: string) => {
    if (scanLockRef.current || previewLoading || preview !== null) return;
    scanLockRef.current = true;
    const extracted = extractLinkCode(rawValue);
    if (!extracted) {
      setBannerError({
        title: 'Ese código QR no es de VoyBus.',
        message: 'Apunta al código pegado junto a la puerta o escribe el código del bus.',
      });
      return;
    }
    setCodeInput(extracted);
    void lookup(extracted, 'QR', 'qr');
  };

  const handleResetQr = () => {
    cancelLookup();
    scanLockRef.current = false;
    clearPreview();
    setBannerError(null);
  };

  const showLinkError = (error: unknown) => {
    const described = describeLinkLookupError(error, mode);
    if (described.fieldError && mode === 'code') {
      clearPreview();
      setServerFieldError(described.fieldError);
    } else if (described.banner) {
      setBannerError(described.banner);
    }
  };

  const handleConfirmLink = async () => {
    if (!preview || !previewCode || linkingRef.current) return;
    linkingRef.current = true;
    setLinking(true);
    setBannerError(null);

    try {
      // Volvió a escanear el bus en que ya va: no se cierra ni se repite la vinculación.
      if (getActiveTripId() === preview.trip.id) {
        router.replace('/viaje');
        return;
      }
      const created = await createLink({ linkCode: previewCode, method: linkMethod });
      await activateLinkedTrip(created);
      router.replace('/viaje');
    } catch (error) {
      if (isApiCode(error, 'ALREADY_LINKED')) {
        const activeId = await resolveExistingActiveLinkId(status === 'user');
        if (activeId && (await isLinkOnTrip(activeId, preview.trip.id))) {
          await adoptExistingLink(activeId);
          router.replace('/viaje');
        } else if (activeId) {
          setReplaceError(null);
          setConflictLinkId(activeId);
        } else {
          setBannerError({
            title: 'Ya tienes un viaje activo.',
            message: 'Ve a la pestaña Viaje para salir del bus anterior e inténtalo de nuevo.',
          });
        }
      } else {
        showLinkError(error);
      }
    } finally {
      linkingRef.current = false;
      setLinking(false);
    }
  };

  const handleReplaceExistingLink = async () => {
    if (!conflictLinkId || !previewCode || replacingLink) return;
    setReplacingLink(true);
    setReplaceError(null);

    try {
      await unlinkConflictingLink(conflictLinkId);
    } catch (error) {
      setReplaceError(describeUnlinkError(error));
      setReplacingLink(false);
      return;
    }

    // La vinculación anterior ya se cerró: un error desde aquí es de la vinculación nueva.
    try {
      const created = await createLink({ linkCode: previewCode, method: linkMethod });
      await activateLinkedTrip(created);
      setConflictLinkId(null);
      router.replace('/viaje');
    } catch (error) {
      setConflictLinkId(null);
      showLinkError(error);
    } finally {
      setReplacingLink(false);
    }
  };

  const cameraActive =
    focused && mode === 'qr' && !previewLoading && preview === null && bannerError === null;
  const showSearchButton = mode === 'code' && (!preview || previewCode !== normalizedCode);

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader title="Subir al bus" backIcon="close" backLabel="Cerrar" onBack={handleClose} />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Spacing.five + insets.bottom },
        ]}
      >
        <View style={styles.column}>
          <View
            role="tablist"
            accessibilityLabel="Modo para ingresar el código del bus"
            style={[styles.modeTabs, { borderColor: theme.border }]}
          >
            <ModeTabButton
              label="Escanear QR"
              icon={ScanLine}
              selected={mode === 'qr'}
              hasLeftDivider={false}
              onPress={() => switchMode('qr')}
            />
            <ModeTabButton
              label="Escribir código"
              icon={Keyboard}
              selected={mode === 'code'}
              hasLeftDivider
              onPress={() => switchMode('code')}
            />
          </View>

          {mode === 'code' ? (
            <View style={styles.codeSection}>
              <TextField
                label="Código del bus"
                help="Está impreso bajo el QR. Por ejemplo, VB-001."
                placeholder="VB-001"
                value={codeInput}
                onChangeText={(value) => {
                  cancelLookup();
                  setCodeInput(value);
                  setServerFieldError(null);
                  setBannerError(null);
                  const nextNormalized = normalizeLinkCodeInput(value);
                  if (preview && nextNormalized !== previewCode) {
                    clearPreview();
                  }
                }}
                onBlur={() => {
                  if (codeInput.trim().length > 0) setTouched(true);
                }}
                error={activeFieldError ?? undefined}
                autoCapitalize="characters"
                autoCorrect={false}
                spellCheck={false}
                returnKeyType="search"
                onSubmitEditing={handleSearchSubmit}
                editable={!previewLoading && !linking}
              />

              {showSearchButton ? (
                <Button
                  label="Buscar bus"
                  loading={previewLoading}
                  loadingLabel="Buscando…"
                  disabled={!normalizedCode || linking}
                  hint={!normalizedCode ? 'Escribe el código del bus para buscarlo.' : undefined}
                  onPress={handleSearchSubmit}
                />
              ) : null}
            </View>
          ) : (
            <>
              {!preview && !previewLoading && !bannerError ? (
                <QrScannerView
                  active={cameraActive}
                  onScanned={handleQrScanned}
                  onSwitchToCode={() => switchMode('code')}
                />
              ) : null}

              {previewLoading ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator
                    size="large"
                    color={theme.primary}
                    accessibilityLabel="Buscando el bus"
                  />
                  <Text style={[Type.body, { color: theme.text }]}>Buscando el bus…</Text>
                </View>
              ) : null}
            </>
          )}

          {bannerError ? (
            <View style={styles.errorActions}>
              <Banner
                variant="error"
                icon={BANNER_ICONS.error}
                title={bannerError.title}
                message={bannerError.message}
              />
              {mode === 'qr' ? (
                <>
                  <Button label="Escanear otro código" onPress={handleResetQr} />
                  <Button
                    variant="secondary"
                    label="Escribir código"
                    onPress={() => switchMode('code')}
                  />
                </>
              ) : null}
            </View>
          ) : null}

          {preview ? (
            <LinkPreviewCard
              preview={preview}
              linking={linking}
              onConfirm={() => void handleConfirmLink()}
              onScanAnother={mode === 'qr' ? handleResetQr : undefined}
            />
          ) : null}
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={conflictLinkId !== null}
        destructive
        icon={Bus}
        title="¿Cambiar a este bus?"
        message="Ya tienes un viaje activo en otro bus. Si cambias ahora, cerraremos la vinculación anterior."
        confirmLabel="Cambiar de bus"
        cancelLabel="Cancelar"
        loading={replacingLink}
        error={replaceError ?? undefined}
        onConfirm={() => void handleReplaceExistingLink()}
        onCancel={() => {
          if (!replacingLink) {
            setConflictLinkId(null);
            setReplaceError(null);
          }
        }}
      />
    </KeyboardAvoidingView>
  );
}

function ModeTabButton({
  label,
  icon,
  selected,
  hasLeftDivider,
  onPress,
}: {
  label: string;
  icon: LucideIcon;
  selected: boolean;
  hasLeftDivider: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();

  return (
    <TabButton
      label={label}
      selected={selected}
      onPress={onPress}
      color={selected ? theme.textSelected : theme.text}
      icon={icon}
      iconSize={18}
      labelStyle={styles.modeTabLabel}
      style={({ pressed }) => [
        styles.modeTab,
        hasLeftDivider && {
          borderLeftWidth: Border.thin,
          borderLeftColor: theme.border,
        },
        {
          backgroundColor: selected ? theme.backgroundSelected : theme.background,
        },
        pressed && styles.tabPressed,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  column: {
    width: '100%',
    maxWidth: ACCOUNT_MAX_WIDTH,
    alignSelf: 'center',
    gap: Spacing.four,
  },
  modeTabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: Border.thin,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  modeTab: {
    flex: 1,
    minWidth: 140,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one + 2,
    minHeight: Touch.min,
    paddingHorizontal: Spacing.two + 4,
    paddingVertical: Spacing.two,
  },
  modeTabLabel: {
    flexShrink: 1,
    textAlign: 'center',
  },
  tabPressed: {
    transform: [{ scale: 0.99 }],
  },
  codeSection: {
    gap: Spacing.three,
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.five,
    gap: Spacing.two,
  },
  errorActions: {
    gap: Spacing.two,
  },
});
