import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, Loader2, RefreshCw, Upload, X } from 'lucide-react';
import { btnPrimary, btnSecondary, Field, inputCls } from './ui';
import { getAuthHeader } from '../lib/firebase';

export interface OdometerScanResult {
  odometerKm: number | null;
  rawText: string;
  confidence: 'high' | 'medium' | 'low';
  notes: string;
}

export interface FuelPumpScanResult {
  totalAmount: number | null;
  litres: number | null;
  pricePerLitre: number | null;
  rawText: string;
  confidence: 'high' | 'medium' | 'low';
  notes: string;
}

interface ScannerModalProps {
  open: boolean;
  mode: 'odometer' | 'fuel-pump';
  onClose: () => void;
  onApplyOdometer?: (km: number) => void;
  onApplyFuelPump?: (values: { totalAmount: string; litres: string; pricePerLitre: string }) => void;
}

function compressImageDataUrl(dataUrl: string, maxDim = 1280): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not process image.'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const out = canvas.toDataURL('image/jpeg', 0.85);
      const base64 = out.split(',')[1] || '';
      resolve({ base64, mimeType: 'image/jpeg' });
    };
    img.onerror = () => reject(new Error('Could not load selected image.'));
    img.src = dataUrl;
  });
}

function waitForVideoReady(video: HTMLVideoElement, timeoutMs = 4000): Promise<void> {
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener('loadeddata', finish);
      video.removeEventListener('canplay', finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    video.addEventListener('loadeddata', finish);
    video.addEventListener('canplay', finish);
  });
}

export function ScannerModal({
  open,
  mode,
  onClose,
  onApplyOdometer,
  onApplyFuelPump,
}: ScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountGenRef = useRef(0);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'unavailable'>('starting');
  const [cameraError, setCameraError] = useState('');
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');

  // Editable extracted results
  const [odoResult, setOdoResult] = useState<OdometerScanResult | null>(null);
  const [odoInput, setOdoInput] = useState('');
  const [fuelResult, setFuelResult] = useState<FuelPumpScanResult | null>(null);
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [litresInput, setLitresInput] = useState('');
  const [pricePerLitreInput, setPricePerLitreInput] = useState('');

  const stopCamera = useCallback(() => {
    mountGenRef.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    const gen = mountGenRef.current;
    setCameraState('starting');
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraState('unavailable');
      setCameraError('Live camera is not available in this browser. Use Take photo or Upload below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      // If modal closed or restarted while awaiting permission, release immediately
      if (gen !== mountGenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
        await waitForVideoReady(video);
      }
      if (gen !== mountGenRef.current) return;
      setCameraState('ready');
    } catch {
      if (gen !== mountGenRef.current) return;
      setCameraState('unavailable');
      setCameraError('Camera access was blocked or unavailable. Use Take photo or Upload below.');
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    setPreviewDataUrl('');
    setScanError('');
    setOdoResult(null);
    setOdoInput('');
    setFuelResult(null);
    setTotalAmountInput('');
    setLitresInput('');
    setPricePerLitreInput('');
    startCamera();
    return () => stopCamera();
  }, [open, startCamera, stopCamera]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const analyzeImage = async (dataUrl: string) => {
    setPreviewDataUrl(dataUrl);
    setScanError('');
    setScanning(true);
    setOdoResult(null);
    setFuelResult(null);
    stopCamera();

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 30000);

    try {
      const { base64, mimeType } = await compressImageDataUrl(dataUrl);
      if (!base64) {
        throw new Error('Captured photo was empty. Please retake or upload a photo.');
      }
      const endpoint = mode === 'odometer' ? '/api/scan/odometer' : '/api/scan/fuel-pump';
      const authHeader = await getAuthHeader();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
        signal: controller.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Scan failed (${res.status}). Please retry.`);
      }

      if (mode === 'odometer') {
        const result = json as OdometerScanResult;
        setOdoResult(result);
        setOdoInput(result.odometerKm != null ? String(Math.round(result.odometerKm)) : '');
      } else {
        const result = json as FuelPumpScanResult;
        setFuelResult(result);
        setTotalAmountInput(result.totalAmount != null ? String(result.totalAmount) : '');
        setLitresInput(result.litres != null ? String(result.litres) : '');
        setPricePerLitreInput(result.pricePerLitre != null ? String(result.pricePerLitre) : '');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setScanError('Scan timed out. Check your internet connection and tap Retake or Retry.');
      } else {
        setScanError(err instanceof Error ? err.message : 'Could not scan photo. Please retry.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setScanning(false);
    }
  };

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setScanError('Camera is still loading. Wait a moment or tap Upload to pick a photo.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setScanError('Could not capture frame from camera. Try Take photo or Upload instead.');
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    if (!dataUrl || dataUrl.length < 100) {
      setScanError('Could not capture photo from camera. Try Take photo or Upload instead.');
      return;
    }
    analyzeImage(dataUrl);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        analyzeImage(reader.result);
      }
    };
    reader.onerror = () => {
      setScanError('Could not read the selected photo. Please try another image.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRetake = () => {
    setPreviewDataUrl('');
    setScanError('');
    setOdoResult(null);
    setFuelResult(null);
    startCamera();
  };

  const handleApply = () => {
    if (mode === 'odometer') {
      const km = Number(odoInput);
      if (!Number.isFinite(km) || km < 0) return;
      onApplyOdometer?.(km);
      onClose();
    } else {
      onApplyFuelPump?.({
        totalAmount: totalAmountInput.trim(),
        litres: litresInput.trim(),
        pricePerLitre: pricePerLitreInput.trim(),
      });
      onClose();
    }
  };

  if (!open) return null;

  const isOdo = mode === 'odometer';
  const hasResult = isOdo ? !!odoResult : !!fuelResult;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-[#06111c]/75 p-2 sm:items-center sm:p-4 backdrop-blur-[3px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={isOdo ? 'Scan odometer' : 'Scan fuel pump machine'}
        className="w-full max-w-[480px] max-h-[94vh] overflow-y-auto rounded-[22px] bg-white p-4 pb-[calc(16px+env(safe-area-inset-bottom))] shadow-[0_24px_80px_rgba(0,0,0,0.4)]"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="m-0 text-[16px] font-extrabold text-ink">
              {isOdo ? 'Scan odometer' : 'Scan fuel pump machine'}
            </h3>
            <p className="m-0 mt-0.5 text-[11px] text-muted">
              {isOdo
                ? 'Frame the total odometer reading on your dashboard.'
                : 'Capture the dispenser screen showing amount, litres, and rate.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-[#eff3f6] text-muted hover:bg-[#e1e8ee] hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Camera / Preview Viewport */}
        <div className="relative overflow-hidden rounded-[16px] bg-[#0e1a24] aspect-[4/3]">
          {!previewDataUrl ? (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`h-full w-full object-cover ${cameraState === 'ready' ? 'opacity-100' : 'opacity-0'}`}
              />
              {cameraState === 'ready' && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                  <div
                    className={`relative w-full ${
                      isOdo ? 'h-24 max-w-[290px]' : 'h-44 max-w-[270px]'
                    }`}
                  >
                    <span className="absolute left-0 top-0 h-6 w-6 rounded-tl-md border-l-[3px] border-t-[3px] border-[#f9a825]" />
                    <span className="absolute right-0 top-0 h-6 w-6 rounded-tr-md border-r-[3px] border-t-[3px] border-[#f9a825]" />
                    <span className="absolute bottom-0 left-0 h-6 w-6 rounded-bl-md border-b-[3px] border-l-[3px] border-[#f9a825]" />
                    <span className="absolute bottom-0 right-0 h-6 w-6 rounded-br-md border-b-[3px] border-r-[3px] border-[#f9a825]" />
                  </div>
                </div>
              )}
              {cameraState === 'starting' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80">
                  <Loader2 className="h-7 w-7 animate-spin" />
                  <span className="text-[12px] font-semibold">Starting camera…</span>
                </div>
              )}
              {cameraState === 'unavailable' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-white/85">
                  <Camera className="h-9 w-9 text-white/60" />
                  <span className="text-[12px] font-semibold leading-snug">{cameraError}</span>
                </div>
              )}
            </>
          ) : (
            <img
              src={previewDataUrl}
              alt={isOdo ? 'Captured odometer photo' : 'Captured fuel pump photo'}
              className="h-full w-full object-contain bg-black"
            />
          )}

          {scanning && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0b1926]/70 text-white backdrop-blur-[1px]">
              <Loader2 className="h-8 w-8 animate-spin text-[#f9a825]" />
              <span className="text-[12px] font-bold">
                {isOdo ? 'Reading odometer digits…' : 'Extracting amount, litres & rate…'}
              </span>
            </div>
          )}
        </div>

        {/* Separate hidden inputs: native camera vs gallery picker */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleFileChange}
        />
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />

        {scanError && (
          <div className="mt-3 rounded-[12px] border border-red/25 bg-red-soft px-3 py-2.5 text-[11px] font-semibold text-red">
            {scanError}
          </div>
        )}

        {/* Controls before capture */}
        {!previewDataUrl && (
          <div className="mt-3.5 flex flex-wrap gap-2">
            {cameraState === 'ready' ? (
              <button
                type="button"
                onClick={handleCapture}
                className="btn-shadow inline-flex flex-1 items-center justify-center gap-2 rounded-[13px] bg-[#f59e0b] px-4 py-3 text-[13px] font-extrabold text-white transition-colors hover:bg-[#d97706]"
              >
                <Camera className="h-4 w-4" /> Capture photo
              </button>
            ) : (
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="btn-shadow inline-flex flex-1 items-center justify-center gap-2 rounded-[13px] bg-[#f59e0b] px-4 py-3 text-[13px] font-extrabold text-white transition-colors hover:bg-[#d97706]"
              >
                <Camera className="h-4 w-4" /> Take photo
              </button>
            )}
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-[13px] bg-[#edf3f6] px-4 py-3 text-[12px] font-bold text-navy hover:bg-[#dfe8ec]"
            >
              <Upload className="h-4 w-4" /> Upload
            </button>
          </div>
        )}

        {/* Editable Extracted Result */}
        {hasResult && !scanning && (
          <div className="mt-3.5 rounded-[14px] border border-line bg-[#f8fafc] p-3">
            {isOdo && odoResult && (
              <>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <b className="text-[12px] font-extrabold text-ink">Detected odometer</b>
                  <span className="text-[10px] font-bold uppercase text-teal">
                    {odoResult.confidence} confidence
                  </span>
                </div>
                <Field
                  label="Odometer reading (km)"
                  hint={odoResult.notes || (odoResult.rawText ? `Detected: ${odoResult.rawText}` : undefined)}
                >
                  <input
                    className={`${inputCls} tabular-nums text-[16px] font-extrabold`}
                    type="number"
                    min={0}
                    value={odoInput}
                    onChange={(e) => setOdoInput(e.target.value)}
                    placeholder="Enter reading if blank"
                  />
                </Field>
              </>
            )}

            {!isOdo && fuelResult && (
              <>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <b className="text-[12px] font-extrabold text-ink">Extracted pump values</b>
                  <span className="text-[10px] font-bold uppercase text-teal">
                    {fuelResult.confidence} confidence
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Field label="Total amount (PKR)">
                    <input
                      className={`${inputCls} tabular-nums font-extrabold`}
                      type="number"
                      step="0.01"
                      min={0}
                      value={totalAmountInput}
                      onChange={(e) => setTotalAmountInput(e.target.value)}
                    />
                  </Field>
                  <Field label="Litres (L)">
                    <input
                      className={`${inputCls} tabular-nums font-extrabold`}
                      type="number"
                      step="0.01"
                      min={0}
                      value={litresInput}
                      onChange={(e) => setLitresInput(e.target.value)}
                    />
                  </Field>
                  <Field label="Price / litre (PKR)">
                    <input
                      className={`${inputCls} tabular-nums font-extrabold`}
                      type="number"
                      step="0.01"
                      min={0}
                      value={pricePerLitreInput}
                      onChange={(e) => setPricePerLitreInput(e.target.value)}
                    />
                  </Field>
                </div>
                {(fuelResult.notes || fuelResult.rawText) && (
                  <p className="m-0 mt-2 text-[10px] text-muted">
                    {fuelResult.notes || fuelResult.rawText}
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* Controls after capture */}
        {previewDataUrl && !scanning && (
          <div className="mt-3.5 flex flex-wrap justify-end gap-2">
            {scanError && (
              <button
                type="button"
                onClick={() => analyzeImage(previewDataUrl)}
                className={btnSecondary}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry scan
              </button>
            )}
            <button type="button" onClick={handleRetake} className={btnSecondary}>
              <Camera className="h-3.5 w-3.5" /> Retake
            </button>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className={btnSecondary}
            >
              <Upload className="h-3.5 w-3.5" /> Gallery
            </button>
            {hasResult && (
              <button
                type="button"
                onClick={handleApply}
                disabled={isOdo ? !odoInput.trim() : !totalAmountInput && !litresInput && !pricePerLitreInput}
                className={`${btnPrimary} disabled:opacity-50`}
              >
                <Check className="h-3.5 w-3.5" /> Use values
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
