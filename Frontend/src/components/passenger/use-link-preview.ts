import { useEffect, useRef, useState } from 'react';

import { describeLinkLookupError, type ErrorNotice } from '@/components/passenger/errors';
import { previewLink, type LinkMethod, type LinkPreview } from '@/services/linksService';

export type EntryMode = 'qr' | 'code';

/**
 * Vista previa del bus antes de vincularse: automática si el código llega en la URL, o
 * a pedido (código escrito o QR). Solo la última búsqueda pinta su resultado.
 */
export function useLinkPreview(urlCode: string | null) {
  const [linkMethod, setLinkMethod] = useState<LinkMethod>(urlCode ? 'QR' : 'CODE');
  const [serverFieldError, setServerFieldError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<ErrorNotice | null>(null);
  const [previewLoading, setPreviewLoading] = useState(Boolean(urlCode));
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [previewCode, setPreviewCode] = useState<string | null>(null);

  const lookupSeqRef = useRef(0);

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

  const lookup = async (code: string, method: LinkMethod, originMode: EntryMode) => {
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

  // La búsqueda en curso queda descartada: su respuesta ya no se pinta.
  const cancelLookup = () => {
    lookupSeqRef.current += 1;
    setPreviewLoading(false);
  };

  const clearPreview = () => {
    setPreview(null);
    setPreviewCode(null);
  };

  return {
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
  };
}
