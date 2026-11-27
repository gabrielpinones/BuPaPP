import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { Bus, Check, Keyboard, ScanLine, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ACCOUNT_MAX_WIDTH } from '@/components/account/AccountScreen';
import { useFocusRing } from '@/components/account/useFocusRing';
import { keyActivation } from '@/components/account/useKeyActivation';
import { LineCode } from '@/components/network/LineCode';
import {
  describeLinkLookupError,
  describeUnlinkError,
  formatDirectionSubtitle,
  formatVehicleLabel,
  isApiCode,
  normalizeLinkCodeInput,
  type ErrorNotice,
} from '@/components/passenger/errors';
import { QrScannerView } from '@/components/passenger/QrScannerView';
import {
  activateLinkedTrip,
  adoptExistingLink,
  getActiveTripId,
  unlinkConflictingLink,
  useLineDetailCached,
} from '@/components/passenger/use-active-trip';
import { BANNER_ICONS, Banner, Button, Card, ConfirmDialog, ScreenHeader, TextField } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  createLink,
  extractLinkCode,
  getLink,
  previewLink,
  readActiveLinkId,
  type LinkMethod,
  type LinkPreview,
} from '@/services/linksService';
import { getHistory } from '@/services/meService';
import { useSession } from '@/services/session';

type EntryMode = 'qr' | 'code';

export default function VincularBusScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { status } = useSession();
  const params = useLocalSearchParams<{ codigo?: string | string[] }>();

  const rawCodigo = Array.isArray(params.codigo) ? params.codigo[0] : params.codigo;
  const urlCode = typeof rawCodigo === 'string' ? extractLinkCode(rawCodigo) : null;

  const [mode, setMode] = useState<EntryMode>(
    Platform.OS === 'web' || Boolean(urlCode) ? 'code' : 'qr',
  );
  const [codeInput, setCodeInput] = useState(urlCode ?? '');
  const [seenUrlCode, setSeenUrlCode] = useState<string | null>(urlCode);
  const [linkMethod, setLinkMethod] = useState<LinkMethod>(urlCode ? 'QR' : 'CODE');

  const [touched, setTouched] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [serverFieldError, setServerFieldError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<ErrorNotice | null>(null);

  const [previewLoading, setPreviewLoading] = useState(Boolean(urlCode));
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [previewCode, setPreviewCode] = useState<string | null>(null);

  const [linking, setLinking] = useState(false);
  const [conflictLinkId, setConflictLinkId] = useState<number | null>(null);
  const [replacingLink, setReplacingLink] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);

  const scanLockRef = useRef(false);
  const lookupSeqRef = useRef(0);
  const linkingRef = useRef(false);

  if (urlCode !== seenUrlCode) {
    setSeenUrlCode(urlCode);
    if (urlCode) {
      setMode('code');
      setCodeInput(urlCode);
      setLinkMethod('QR');
      setPreview(null);
      setPreviewCode(null);
      setServerFieldError(null);
      setBannerError(null);
      setPreviewLoading(true);
    }
  }

  // Cuando el código llega por el parámetro `codigo` de la URL, pide la vista previa automáticamente.
  useEffect(() => {
    if (!urlCode) return;
    const seq = ++lookupSeqRef.current;
    let active = true;

    previewLink(urlCode)
      .then((res) => {
        if (!active || seq !== lookupSeqRef.current) return;
        setPreview(res);
        setPreviewCode(urlCode);
        setServerFieldError(null);
        setBannerError(null);
      })
      .catch((error) => {
        if (!active || seq !== lookupSeqRef.current) return;
        const described = describeLinkLookupError(error, 'code');
        setPreview(null);
        setPreviewCode(null);
        setServerFieldError(described.fieldError ?? null);
        setBannerError(described.banner ?? null);
      })
      .finally(() => {
        if (active && seq === lookupSeqRef.current) {
          setPreviewLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [urlCode]);

  const previewLineDetail = useLineDetailCached(preview?.trip.line.id ?? null);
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
      setPreview(null);
      setPreviewCode(null);
      setPreviewLoading(false);
      lookupSeqRef.current += 1;
    }
  };

  const runPreviewLookup = async (code: string, method: LinkMethod, originMode: EntryMode) => {
    const seq = ++lookupSeqRef.current;
    setPreviewLoading(true);
    setLinkMethod(method);
    setServerFieldError(null);
    setBannerError(null);
    setPreview(null);
    setPreviewCode(null);

    try {
      const result = await previewLink(code);
      if (seq !== lookupSeqRef.current) return;
      setPreview(result);
      setPreviewCode(code);
    } catch (error) {
      if (seq !== lookupSeqRef.current) return;
      const described = describeLinkLookupError(error, originMode);
      setServerFieldError(described.fieldError ?? null);
      setBannerError(described.banner ?? null);
    } finally {
      if (seq === lookupSeqRef.current) {
        setPreviewLoading(false);
      }
    }
  };

  const handleSearchSubmit = () => {
    setSubmitAttempted(true);
    if (!normalizedCode || previewLoading || linking) return;
    void runPreviewLookup(normalizedCode, 'CODE', 'code');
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
    void runPreviewLookup(extracted, 'QR', 'qr');
  };

  const handleResetQr = () => {
    lookupSeqRef.current += 1;
    scanLockRef.current = false;
    setPreview(null);
    setPreviewCode(null);
    setPreviewLoading(false);
    setBannerError(null);
  };

  const resolveExistingActiveLinkId = async (): Promise<number | null> => {
    const stored = await readActiveLinkId();
    if (stored) return stored;
    if (status === 'user') {
      try {
        const history = await getHistory({ page: 1, pageSize: 20 });
        const openItem = history.items.find((item) => item.unlinkedAt === null);
        return openItem?.linkageId ?? null;
      } catch {
        return null;
      }
    }
    return null;
  };

  // ¿La vinculación activa que informó el 409 es de este mismo viaje?
  const isLinkOnTrip = async (linkId: number, tripId: number) => {
    try {
      const existing = await getLink(linkId);
      return existing.status === 'ACTIVE' && existing.trip?.id === tripId;
    } catch {
      return false;
    }
  };

  const showLinkError = (error: unknown) => {
    const described = describeLinkLookupError(error, mode);
    if (described.fieldError && mode === 'code') {
      setPreview(null);
      setPreviewCode(null);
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
        const activeId = await resolveExistingActiveLinkId();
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
                  lookupSeqRef.current += 1;
                  setPreviewLoading(false);
                  setCodeInput(value);
                  setServerFieldError(null);
                  setBannerError(null);
                  const nextNormalized = normalizeLinkCodeInput(value);
                  if (preview && nextNormalized !== previewCode) {
                    setPreview(null);
                    setPreviewCode(null);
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
            <Card>
              <View style={styles.previewHeader}>
                <LineCode
                  code={preview.trip.line.code}
                  color={previewLineDetail?.color ?? ''}
                />
                <View style={styles.previewHeaderTexts}>
                  <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
                    {formatVehicleLabel(preview.trip.vehicleIdentifier)}
                  </Text>
                  <Text style={[Type.body, { color: theme.textSecondary }]}>
                    {formatDirectionSubtitle(
                      preview.trip.direction,
                      preview.trip.line.name,
                      previewLineDetail,
                    )}
                  </Text>
                </View>
              </View>

              <Text style={[Type.body, styles.previewQuestion, { color: theme.text }]}>
                ¿Es el bus en que vas? Al vincularte podrás pedir tu parada.
              </Text>

              <View style={styles.previewButtons}>
                <Button
                  label="Vincularme al bus"
                  loading={linking}
                  loadingLabel="Vinculando…"
                  onPress={() => void handleConfirmLink()}
                />
                {mode === 'qr' ? (
                  <Button
                    variant="secondary"
                    label="Escanear otro código"
                    disabled={linking}
                    onPress={handleResetQr}
                  />
                ) : null}
              </View>
            </Card>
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
  icon: Icon,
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
  const { handlers, ringStyle } = useFocusRing();
  const textColor = selected ? theme.textSelected : theme.text;

  return (
    <Pressable
      role="tab"
      aria-selected={selected}
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      {...keyActivation(onPress)}
      {...handlers}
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
        ringStyle,
      ]}
    >
      {selected ? (
        <Check size={18} color={textColor} strokeWidth={2.5} aria-hidden />
      ) : (
        <Icon size={18} color={textColor} strokeWidth={2} aria-hidden />
      )}
      <Text style={[Type.bodyStrong, styles.modeTabLabel, { color: textColor }]}>{label}</Text>
    </Pressable>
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
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.three,
  },
  previewHeaderTexts: {
    flex: 1,
    minWidth: 140,
    gap: Spacing.half,
  },
  previewQuestion: {
    marginTop: Spacing.one,
  },
  previewButtons: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
});
