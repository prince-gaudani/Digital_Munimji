import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import useGujaratiVoice from '../hooks/useGujaratiVoice';

export const TUTORIAL_STEPS = [
  {
    id: 'sell',
    targetId: 'home-card-sell',
    badge: '🟢 ૧ / ૪ • વેચાણ',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    title: 'વેચો (Quick Sell)',
    instruction:
      'આ લીલા બટનથી ગ્રાહકનું ઝડપી બિલ બનાવો. વસ્તુ પર +1 દબાવો કે બારકોડ સ્કેન કરો અને WhatsApp પર બિલ મોકલો.',
    voiceText:
      'પગલું એક, વેચો. આ લીલા બટનથી તમે ગ્રાહકનું ઝડપી બિલ બનાવી શકો છો, બારકોડ સ્કેન કરી શકો છો અને WhatsApp પર બિલ મોકલી શકો છો.',
  },
  {
    id: 'purchase',
    targetId: 'home-card-purchase',
    badge: '🔵 ૨ / ૪ • ખરીદી',
    badgeClass: 'bg-blue-100 text-blue-900 border-blue-300',
    title: 'માલ નાખો (Purchase & Stock)',
    instruction:
      'આ વાદળી બટનથી નવો ખરીદેલો માલ, વેપારીનું નામ, ભાવ અને એક્સપાયરી તારીખ દુકાનમાં ઉમેરો.',
    voiceText:
      'પગલું બે, માલ નાખો. આ વાદળી બટનથી નવો આવેલો માલ, ખરીદ ભાવ અને એક્સપાયરી તારીખ ઉમેરી શકાય છે.',
  },
  {
    id: 'predict',
    targetId: 'home-card-predict',
    badge: '🟣 ૩ / ૪ • સ્માર્ટ અંદાજ',
    badgeClass: 'bg-purple-100 text-purple-900 border-purple-300',
    title: 'આગળનો અંદાજ (N-Days Prediction)',
    instruction:
      'આ જાંબલી બટનથી આવનારા 1 થી 1095 દિવસમાં કેટલો માલ વેચાશે તેનો અંદાજ જુઓ અને એક ક્લિકમાં ઓર્ડર મોકલો.',
    voiceText:
      'પગલું ત્રણ, આગળનો અંદાજ. આ જાંબલી બટનથી આવનારા દિવસોમાં કેટલો માલ મંગાવવો તેનો અંદાજ જાણી શકાય છે અને વેપારીને WhatsApp ઓર્ડર મોકલી શકાય છે.',
  },
  {
    id: 'munimji',
    targetId: 'home-card-munimji',
    badge: '🟡 ૪ / ૪ • મુનીમજી સહાયક',
    badgeClass: 'bg-amber-100 text-amber-950 border-amber-300',
    title: 'મુનીમજી (Gujarati Voice Assistant)',
    instruction:
      'આ પીળા બટનથી તમારા ડિજિટલ મુનીમજીને ગુજરાતીમાં બોલીને કે લખીને નફો, એક્સપાયરી અને બાકી હિસાબ પૂછો!',
    voiceText:
      'પગલું ચાર, મુનીમજી સહાયક. આ પીળા બટનથી તમે ગુજરાતીમાં બોલીને આજનો નફો, એક્સપાયરી માલ અને વેપારીનો બાકી હિસાબ પૂછી શકો છો.',
  },
];

export default function TutorialOverlay({ isOpen, onClose, onComplete }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [spotlightRect, setSpotlightRect] = useState(null);
  const {
    ttsSupported,
    ttsEnabled,
    isSpeaking,
    speak,
    stopSpeaking,
    toggleTts,
  } = useGujaratiVoice({ defaultTtsEnabled: true });

  const currentStep = TUTORIAL_STEPS[stepIndex] || TUTORIAL_STEPS[0];

  const measureTarget = useCallback(() => {
    if (!isOpen || !currentStep) return;
    const el = document.getElementById(currentStep.targetId);
    if (!el) {
      setSpotlightRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const pad = 8;
    setSpotlightRect({
      top: Math.max(8, rect.top - pad),
      left: Math.max(8, rect.left - pad),
      width: Math.min(window.innerWidth - 16, rect.width + pad * 2),
      height: rect.height + pad * 2,
      rawTop: rect.top,
      rawBottom: rect.bottom,
    });
  }, [isOpen, currentStep]);

  // Reset step to 0 whenever tutorial opens
  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
    } else {
      stopSpeaking();
    }
  }, [isOpen, stopSpeaking]);

  // Scroll highlighted card into view and re-measure on resize/scroll
  useEffect(() => {
    if (!isOpen || !currentStep) return undefined;

    const el = document.getElementById(currentStep.targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    const timer = setTimeout(measureTarget, 180);
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [isOpen, currentStep, measureTarget]);

  // Narrate current step in Gujarati when step changes
  useEffect(() => {
    if (!isOpen || !currentStep) return undefined;
    const timer = setTimeout(() => {
      if (ttsEnabled) {
        speak(currentStep.voiceText);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [isOpen, stepIndex, currentStep, ttsEnabled, speak]);

  const handleFinish = useCallback(() => {
    stopSpeaking();
    onComplete?.();
    onClose?.();
  }, [stopSpeaking, onComplete, onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleFinish();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleFinish]);

  if (!isOpen) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;

  // Position tooltip card above spotlight if card is in lower half of screen, else below/bottom
  const placeCardAbove =
    spotlightRect && spotlightRect.rawTop > window.innerHeight * 0.48;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="એપ શીખો - માર્ગદર્શન"
      className="fixed inset-0 z-50"
    >
      {/* Dimmed backdrop when target isn't measured yet */}
      {!spotlightRect && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-[1px]" />
      )}

      {/* Spotlight cutout frame */}
      {spotlightRect && (
        <div
          aria-hidden="true"
          style={{
            top: `${spotlightRect.top}px`,
            left: `${spotlightRect.left}px`,
            width: `${spotlightRect.width}px`,
            height: `${spotlightRect.height}px`,
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.8)',
          }}
          className="pointer-events-none fixed rounded-[28px] ring-4 ring-amber-400 transition-all duration-300"
        />
      )}

      {/* Gujarati Instruction Tooltip Card */}
      <div
        style={
          spotlightRect
            ? placeCardAbove
              ? {
                  bottom: `${Math.max(
                    16,
                    window.innerHeight - spotlightRect.top + 14,
                  )}px`,
                }
              : {
                  top: `${Math.min(
                    window.innerHeight - 270,
                    spotlightRect.top + spotlightRect.height + 14,
                  )}px`,
                }
            : { bottom: '24px' }
        }
        className="fixed left-1/2 z-50 w-[calc(100%-24px)] max-w-md -translate-x-1/2 rounded-3xl border-2 border-amber-400 bg-white p-5 shadow-2xl transition-all duration-300"
      >
        {/* Top Row: Step Badge + Voice + Skip */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-extrabold ${currentStep.badgeClass}`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {currentStep.badge}
          </span>

          <div className="flex items-center gap-1.5">
            {ttsSupported && (
              <>
                <button
                  type="button"
                  onClick={() => speak(currentStep.voiceText, { force: true })}
                  aria-label="ફરીથી અવાજમાં સાંભળો"
                  className={`flex h-9 items-center gap-1 rounded-xl border px-2.5 text-xs font-extrabold transition ${
                    isSpeaking
                      ? 'border-amber-500 bg-amber-100 text-amber-950'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <Volume2 className={`h-4 w-4 ${isSpeaking ? 'animate-pulse' : ''}`} />
                  <span>સાંભળો</span>
                </button>
                <button
                  type="button"
                  onClick={toggleTts}
                  aria-label={ttsEnabled ? 'અવાજ બંધ કરો' : 'અવાજ ચાલુ કરો'}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                >
                  {ttsEnabled ? (
                    <Volume2 className="h-4 w-4 text-emerald-700" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-slate-400" />
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleFinish}
              aria-label="ટ્યુટોરિયલ બંધ કરો"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Large Gujarati Title & Instructions */}
        <h3 className="text-xl font-extrabold text-slate-950">
          {currentStep.title}
        </h3>
        <p className="mt-1.5 text-base font-bold leading-relaxed text-slate-700">
          {currentStep.instruction}
        </p>

        {/* Progress Dots */}
        <div className="mt-4 flex items-center justify-center gap-2">
          {TUTORIAL_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              aria-label={`પગલું ${idx + 1}`}
              onClick={() => setStepIndex(idx)}
              className={`h-2.5 rounded-full transition-all ${
                idx === stepIndex
                  ? 'w-7 bg-slate-900'
                  : 'w-2.5 bg-slate-300 hover:bg-slate-400'
              }`}
            />
          ))}
        </div>

        {/* Navigation Footer */}
        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleFinish}
            className="min-h-[44px] rounded-2xl px-3 text-sm font-extrabold text-slate-500 hover:bg-slate-100"
          >
            છોડો
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="flex min-h-[46px] items-center gap-1 rounded-2xl border border-slate-300 bg-white px-4 text-sm font-extrabold text-slate-800 active:scale-95"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>પાછળ</span>
              </button>
            )}

            {!isLast ? (
              <button
                type="button"
                onClick={() =>
                  setStepIndex((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))
                }
                className="flex min-h-[46px] items-center gap-1.5 rounded-2xl bg-slate-900 px-5 text-sm font-extrabold text-amber-400 shadow active:scale-95"
              >
                <span>આગળ</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="flex min-h-[46px] items-center gap-1.5 rounded-2xl bg-emerald-600 px-5 text-sm font-extrabold text-white shadow active:scale-95"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>સમજાઈ ગયું</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
