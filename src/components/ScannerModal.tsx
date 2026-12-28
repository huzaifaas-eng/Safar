import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, Loader2, RefreshCw, Upload, X, ZoomIn, ZoomOut } from 'lucide-react';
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

interface EncodedPhoto {
  previewUrl: string;
  base64: string;
  mimeType: string;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: number | undefined;
  return Promise.race([
    promise.finally(() => {
      if (timer !== undefined) window.clearTimeout(timer);
    }),
    new Promise<T>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error(message)), ms);
    }),
  ]);
}

function compressImageFromSrc(src: string, maxDim = 1200): Promise<EncodedPhoto> {
  const work = new Promise<EncodedPhoto>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      if (!natW || !natH) {
        reject(new Error('Could not read photo dimensions. Please try another photo.'));
        return;
      }
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const w = Math.max(1, Math.round(natW * scale));
      const h = Math.max(1, Math.round(natH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not process photo.'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const out = canvas.toDataURL('image/jpeg', 0.84);
      const base64 = out.split(',')[1] || '';
      if (!base64) {
        reject(new Error('Compressed photo was empty.'));
        return;
      }
      resolve({ previewUrl: out, base64, mimeType: 'image/jpeg' });
    };
    img.onerror = () => reject(new Error('Could not load selected photo. Please use JPEG or PNG.'));
    img.src = src;
  });

  return withTimeout(
    work,
    10000,
    'Photo took too long to prepare. Try a smaller photo or retake.'
  );
}

function captureVideoResized(
  video: HTMLVideoElement,
  maxDim = 1200,
  digitalZoom = 1
): EncodedPhoto | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;
  const z = Math.max(1, digitalZoom);
  const srcW = vw / z;
  const srcH = vh / z;
  const srcX = (vw - srcW) / 2;
  const srcY = (vh - srcH) / 2;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, srcX, srcY, srcW, srcH, 0, 0, w, h);
  const out = canvas.toDataURL('image/jpeg', 0.84);
  const base64 = out.split(',')[1] || '';
  if (!base64) return null;
  return { previewUrl: out, base64, mimeType: 'image/jpeg' };
}

function getTouchDistance(t1: Touch, t2: Touch): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

interface ZoomCapableCapabilities extends MediaTrackCapabilities {
  zoom?: { min?: number; max?: number; step?: number };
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
  const viewportRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const hwZoomSupportedRef = useRef(false);
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const zoomRef = useRef(1);
  const mountGenRef = useRef(0);
  const scanGenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const lastPhotoRef = useRef<EncodedPhoto | null>(null);

  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'unavailable'>('starting');
  const [cameraError, setCameraError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [zoomMin, setZoomMin] = useState(1);
  const [zoomMax, setZoomMax] = useState(4);
  const [zoomStep, setZoomStep] = useState(0.1);
  const [hwZoomActive, setHwZoomActive] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [scanStage, setScanStage] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [scanError, setScanError] = useState('');

  // Editable extracted results
  const [odoResult, setOdoResult] = useState<OdometerScanResult | null>(null);
  const [odoInput, setOdoInput] = useState('');
  const [fuelResult, setFuelResult] = useState<FuelPumpScanResult | null>(null);
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [litresInput, setLitresInput] = useState('');
  const [pricePerLitreInput, setPricePerLitreInput] = useState('');

  const cancelActiveScan = useCallback(() => {
    scanGenRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setScanning(false);
    setScanStage('');
  }, []);

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clamped = Math.round(Math.min(zoomMax, Math.max(zoomMin, nextZoom)) * 100) / 100;
      zoomRef.current = clamped;
      setZoom(clamped);

      const track = videoTrackRef.current;
      if (hwZoomSupportedRef.current && track) {
        track
          .applyConstraints({
            advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
          })
          .catch(() => {
            // Fall back smoothly to digital zoom if the device rejects hardware zoom
            hwZoomSupportedRef.current = false;
            setHwZoomActive(false);
          });
      }
    },
    [zoomMax, zoomMin]
  );

  const stopCamera = useCallback(() => {
    mountGenRef.current += 1;
    videoTrackRef.current = null;
    hwZoomSupportedRef.current = false;
    setHwZoomActive(false);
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
      if (gen !== mountGenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0] || null;
      videoTrackRef.current = track;

      // Detect native optical/sensor zoom capability; otherwise use digital zoom up to 4x
      let nextMin = 1;
      let nextMax = 4;
      let nextStep = 0.1;
      let supportsHw = false;
      if (track && typeof track.getCapabilities === 'function') {
        const caps = track.getCapabilities() as ZoomCapableCapabilities;
        if (caps.zoom && typeof caps.zoom.max === 'number' && caps.zoom.max > 1) {
          nextMin = Math.max(1, caps.zoom.min ?? 1);
          nextMax = Math.min(8, Math.max(2, caps.zoom.max));
          nextStep = caps.zoom.step && caps.zoom.step > 0 ? caps.zoom.step : 0.1;
          supportsHw = true;
        }
      }
      hwZoomSupportedRef.current = supportsHw;
      setHwZoomActive(supportsHw);
      setZoomMin(nextMin);
      setZoomMax(nextMax);
      setZoomStep(nextStep);
      zoomRef.current = nextMin;
      setZoom(nextMin);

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
      cancelActiveScan();
      stopCamera();
      return;
    }
    lastPhotoRef.current = null;
    setPreviewDataUrl('');
    setScanError('');
    setElapsedSec(0);
    setOdoResult(null);
    setOdoInput('');
    setFuelResult(null);
    setTotalAmountInput('');
    setLitresInput('');
    setPricePerLitreInput('');
    startCamera();
    return () => {
      cancelActiveScan();
      stopCamera();
    };
  }, [open, startCamera, stopCamera, cancelActiveScan]);

  useEffect(() => {
    if (!scanning) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [scanning]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Handle two-finger pinch-to-zoom inside the camera viewport without zooming the page
  useEffect(() => {
    const el = viewportRef.current;
    if (!open || !el || previewDataUrl || cameraState !== 'ready') return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        pinchStartRef.current = {
          dist: getTouchDistance(e.touches[0], e.touches[1]),
          zoom: zoomRef.current,
        };
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartRef.current && pinchStartRef.current.dist > 0) {
        e.preventDefault();
        const dist = getTouchDistance(e.touches[0], e.touches[1]);
        const ratio = dist / pinchStartRef.current.dist;
        applyZoom(pinchStartRef.current.zoom * ratio);
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartRef.current = null;
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [open, previewDataUrl, cameraState, applyZoom]);

  const sendPhotoForScan = async (photo: EncodedPhoto) => {
    cancelActiveScan();
    const myGen = scanGenRef.current;
    lastPhotoRef.current = photo;

    setPreviewDataUrl(photo.previewUrl);
    setScanError('');
    setScanning(true);
    setScanStage('Checking sign-in…');
    setOdoResult(null);
    setFuelResult(null);
    stopCamera();

    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 25000);

    try {
      const authHeader = await getAuthHeader();
      if (myGen !== scanGenRef.current) return;

      setScanStage(
        mode === 'odometer' ? 'Reading odometer digits…' : 'Extracting amount, litres & rate…'
      );

      const endpoint = mode === 'odometer' ? '/api/scan/odometer' : '/api/scan/fuel-pump';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ imageBase64: photo.base64, mimeType: photo.mimeType }),
        signal: controller.signal,
      });
      if (myGen !== scanGenRef.current) return;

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
      if (myGen !== scanGenRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') {
        setScanError('Scan timed out after 25 seconds. Check your internet and tap Retry scan.');
      } else {
        setScanError(err instanceof Error ? err.message : 'Could not scan photo. Please retry.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (myGen === scanGenRef.current) {
        abortRef.current = null;
        setScanning(false);
        setScanStage('');
      }
    }
  };

  const handleCapture = () => {
    const digitalZoom = hwZoomActive ? 1 : zoomRef.current;
    const photo = videoRef.current
      ? captureVideoResized(videoRef.current, 1200, digitalZoom)
      : null;
    if (!photo) {
      setScanError('Camera frame is not ready yet. Wait a moment or tap Upload / Take photo.');
      return;
    }
    sendPhotoForScan(photo);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    cancelActiveScan();
    const myGen = scanGenRef.current;
    stopCamera();
    setScanError('');
    setScanning(true);
    setScanStage('Preparing photo…');
    setOdoResult(null);
    setFuelResult(null);

    const objectUrl = URL.createObjectURL(file);
    setPreviewDataUrl(objectUrl);

    try {
      const encoded = await compressImageFromSrc(objectUrl, 1200);
      if (myGen !== scanGenRef.current) return;
      await sendPhotoForScan(encoded);
    } catch (err) {
      if (myGen !== scanGenRef.current) return;
      setScanning(false);
      setScanStage('');
      setScanError(err instanceof Error ? err.message : 'Could not read selected photo.');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleRetake = () => {
    cancelActiveScan();
    lastPhotoRef.current = null;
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
        <div
          ref={viewportRef}
          className="relative overflow-hidden rounded-[16px] bg-[#0e1a24] aspect-[4/3] touch-none select-none"
        >
          {!previewDataUrl ? (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                style={
                  !hwZoomActive && zoom > 1
                    ? { transform: `scale(${zoom})`, transformOrigin: 'center center' }
                    : undefined
                }
                className={`h-full w-full object-cover transition-transform duration-75 ${
                  cameraState === 'ready' ? 'opacity-100' : 'opacity-0'
                }`}
              />
              {cameraState === 'ready' && (
                <>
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
                  {zoom > 1.01 && (
                    <button
                      type="button"
                      onClick={() => applyZoom(zoomMin)}
                      title="Tap to reset zoom"
                      className="absolute right-2.5 top-2.5 rounded-full bg-[#091826]/75 px-2.5 py-1 text-[10px] font-extrabold text-white backdrop-blur-sm tabular-nums hover:bg-[#091826]/90"
                    >
                      {zoom.toFixed(1)}× · Reset
                    </button>
                  )}
                </>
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
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0b1926]/75 px-4 text-center text-white backdrop-blur-[1px]">
              <Loader2 className="h-8 w-8 animate-spin text-[#f9a825]" />
              <span className="text-[12px] font-bold">
                {scanStage || (isOdo ? 'Reading odometer digits…' : 'Extracting amount, litres & rate…')}
              </span>
              {elapsedSec >= 3 && (
                <span className="text-[10px] font-semibold text-white/75 tabular-nums">
                  {elapsedSec}s elapsed
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  cancelActiveScan();
                  setScanError('Scan cancelled. Tap Retry scan or Retake.');
                }}
                className="mt-1 rounded-[10px] border border-white/30 bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-white/20"
              >
                Cancel
              </button>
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

        {/* Camera Zoom Controls (live viewfinder only) */}
        {!previewDataUrl && cameraState === 'ready' && (
          <div className="mt-3 rounded-[14px] border border-line bg-[#f4f7fa] px-3 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => applyZoom(zoom - 0.25)}
                disabled={zoom <= zoomMin + 0.01}
                aria-label="Zoom out"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] border border-line bg-white text-navy hover:bg-[#edf3f6] disabled:opacity-40"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <input
                type="range"
                aria-label="Camera zoom level"
                min={zoomMin}
                max={zoomMax}
                step={Math.max(0.05, Math.min(0.25, zoomStep))}
                value={zoom}
                onChange={(e) => applyZoom(Number(e.target.value))}
                className="h-2 flex-1 cursor-pointer accent-teal"
              />
              <button
                type="button"
                onClick={() => applyZoom(zoom + 0.25)}
                disabled={zoom >= zoomMax - 0.01}
                aria-label="Zoom in"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] border border-line bg-white text-navy hover:bg-[#edf3f6] disabled:opacity-40"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <span className="min-w-[38px] text-right text-[11px] font-extrabold text-navy tabular-nums">
                {zoom.toFixed(1)}×
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4]
                  .filter((preset) => preset <= zoomMax + 0.01)
                  .map((preset) => {
                    const active = Math.abs(zoom - preset) < 0.15;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => applyZoom(preset)}
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold transition-colors tabular-nums ${
                          active
                            ? 'bg-teal text-white'
                            : 'border border-line bg-white text-muted hover:text-ink'
                        }`}
                      >
                        {preset}×
                      </button>
                    );
                  })}
              </div>
              <span className="text-[10px] font-medium text-muted">
                Pinch inside camera to zoom
              </span>
            </div>
          </div>
        )}

        {/* Controls before capture */}
        {!previewDataUrl && (
          <div className="mt-3 flex flex-wrap gap-2">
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
            {scanError && lastPhotoRef.current && (
              <button
                type="button"
                onClick={() => sendPhotoForScan(lastPhotoRef.current!)}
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
