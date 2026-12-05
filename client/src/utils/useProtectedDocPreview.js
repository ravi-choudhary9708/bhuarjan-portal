import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchProtectedBlob } from './api';

/**
 * Loads a JWT-protected claim document as an object URL and revokes stale URLs automatically.
 */
export function useProtectedDocPreview(selectedDoc) {
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [preview, setPreview] = useState(null);
  const activeBlobUrlRef = useRef('');

  const revokePreviewUrl = useCallback(() => {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = '';
    }
  }, []);

  const resetPreview = useCallback(() => {
    revokePreviewUrl();
    setPreview(null);
    setPreviewError('');
  }, [revokePreviewUrl]);

  useEffect(() => {
    return () => revokePreviewUrl();
  }, [revokePreviewUrl]);

  useEffect(() => {
    if (!selectedDoc) return undefined;

    const controller = new AbortController();
    let cancelled = false;

    async function loadBlob() {
      setPreviewLoading(true);
      setPreviewError('');
      try {
        const blob = await fetchProtectedBlob(selectedDoc.id, controller.signal);
        if (cancelled) return;
        revokePreviewUrl();
        const objectUrl = URL.createObjectURL(blob);
        activeBlobUrlRef.current = objectUrl;
        setPreview({
          url: objectUrl,
          mime:
            blob.type ||
            (selectedDoc.file_name.toLowerCase().endsWith('.pdf')
              ? 'application/pdf'
              : 'image/jpeg'),
          fileName: selectedDoc.file_name,
          docType: selectedDoc.doc_type,
        });
      } catch (err) {
        if (!cancelled && err.name !== 'AbortError') {
          setPreviewError(err.message);
          setPreview(null);
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }

    loadBlob();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedDoc, revokePreviewUrl]);

  return {
    previewLoading,
    previewError,
    preview,
    resetPreview,
  };
}
