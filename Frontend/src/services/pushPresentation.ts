export interface ForegroundPresentation {
  shouldShowBanner: boolean;
  shouldShowList: boolean;
  shouldPlaySound: boolean;
  shouldSetBadge: boolean;
}

const SUPPRESSED: ForegroundPresentation = {
  shouldShowBanner: false,
  shouldShowList: false,
  shouldPlaySound: false,
  shouldSetBadge: false,
};

const DEFAULT_PRESENTATION: ForegroundPresentation = {
  shouldShowBanner: true,
  shouldShowList: true,
  shouldPlaySound: false,
  shouldSetBadge: false,
};

// En primer plano StopAlertsCard ya avisa y suena ante STOP_REQUESTED; suprimir el push evita doble aviso.
export function foregroundPresentation(type: unknown): ForegroundPresentation {
  if (type === 'STOP_REQUESTED') return { ...SUPPRESSED };
  return { ...DEFAULT_PRESENTATION };
}
