import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Keyboard, X } from 'lucide-react';

const SCANNER_REGION_ID = 'munimji-qr-reader';

export default function BarcodeScanner({ isOpen, onClose, onDetected }) {
  const scannerRef = useRef(null);
  const detectedRef = useRef(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;

    let cancelled = false;
    detectedRef.current = false;
    setCameraError('');
    setIsStarting(true);

    const stopScanner = async () => {
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        try {
          if (instance.isScanning) {
            await instance.stop();
          }
          await instance.clear();
        } catch {
          // Ignore cleanup errors when camera stream was never opened.
        }
      }
    };

    const startScanner = async () => {
      try {
        const html5QrCode = new Html5Qrcode(SCANNER_REGION_ID);
        scannerRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 240, height: 140 },
            aspectRatio: 1.4,
          },
          (decodedText) => {
            if (detectedRef.current || cancelled) return;
            detectedRef.current = true;
            const code = String(decodedText || '').trim();
            if (code) {
              stopScanner().finally(() => {
                onDetected?.(code);
                onClose?.();
              });
            }
          },
          () => {
            // Frame scan miss — ignore silently
          },
        );
        if (!cancelled) {
          setIsStarting(false);
        }
      } catch (err) {
        if (!cancelled) {
          setIsStarting(false);
          setCameraError(
            err?.message?.includes('Permission') || err?.name === 'NotAllowedError'
              ? 'કેમેરાની પરવાનગી નથી મળી. નીચે બારકોડ નંબર લખી શકો છો.'
              : 'કેમેરા શરૂ થઈ શક્યો નથી. નીચે મેન્યુઅલ બારકોડ દાખલ કરો.',
          );
        }
      }
    };

    const timer = setTimeout(startScanner, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      stopScanner();
    };
  }, [isOpen, onClose, onDetected]);

  if (!isOpen) return null;

  const handleManualSubmit = (e) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    setManualCode('');
    onDetected?.(cleaned);
    onClose?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="બારકોડ સ્કેનર"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-emerald-400" />
            <h2 className="text-lg font-extrabold">બારકોડ સ્કેન કરો</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="બંધ કરો"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-800 text-white hover:bg-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="relative overflow-hidden rounded-2xl border-2 border-emerald-500 bg-slate-950">
            <div id={SCANNER_REGION_ID} className="min-h-[240px] w-full" />
            {isStarting && !cameraError && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 text-sm font-bold text-white">
                કેમેરા શરૂ થઈ રહ્યો છે...
              </div>
            )}
          </div>

          {cameraError && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
              {cameraError}
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-2 border-t border-slate-200 pt-3">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
              <Keyboard className="h-4 w-4" />
              <span>અથવા બારકોડ નંબર લખો (દા.ત. 8901262010016):</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="બારકોડ નંબર..."
                className="min-h-[48px] flex-1 rounded-xl border border-slate-300 px-3 text-base font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[48px] rounded-xl bg-emerald-600 px-4 text-sm font-extrabold text-white active:scale-95"
              >
                ઉમેરો
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
