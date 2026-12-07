import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { askMunimji } from '../api/munimjiApi';
import { extractApiError } from '../api/client';
import useGujaratiVoice from '../hooks/useGujaratiVoice';

const QUICK_CHIPS = [
  'આજનો નફો',
  'એક્સપાયર માલ',
  'શું મંગાવવું?',
  'સપ્લાયર બાકી હિસાબ',
  'એપ શીખો',
];

export default function MunimjiChat({
  isOpen,
  onClose,
  shop,
  onStartTutorial,
}) {
  const navigate = useNavigate();
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      sender: 'bot',
      text: 'નમસ્તે! હું તમારો ડિજિટલ મુનીમજી છું. આજનો નફો, એક્સપાયર માલ, સ્ટોક અંદાજ કે વેપારી હિસાબ વિશે બોલીને કે લખીને પૂછો!',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef(null);

  const {
    sttSupported,
    ttsSupported,
    isListening,
    isSpeaking,
    ttsEnabled,
    interimTranscript,
    voiceError,
    setVoiceError,
    toggleListening,
    stopListening,
    speak,
    stopSpeaking,
    toggleTts,
  } = useGujaratiVoice({
    lang: 'gu-IN',
  });

  useEffect(() => {
    if (isOpen) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else {
      stopListening();
      stopSpeaking();
    }
  }, [messages, isOpen, stopListening, stopSpeaking]);

  const sendQuery = useCallback(
    async (rawText) => {
      const query = String(rawText || '').trim();
      if (!query || loading) return;

      // Clicking "એપ શીખો" launches the interactive home spotlight tutorial immediately
      if (query === 'એપ શીખો') {
        onClose?.();
        onStartTutorial?.();
        return;
      }

      const userMsg = { id: `u-${Date.now()}`, sender: 'user', text: query };
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setVoiceError('');

      if (!shop?.id) {
        const msgText =
          'દુકાનની માહિતી હજુ લોડ થઈ નથી. કૃપા કરીને થોડી વાર પછી ફરી પ્રયાસ કરો.';
        setMessages((prev) => [
          ...prev,
          { id: `b-${Date.now()}`, sender: 'bot', text: msgText },
        ]);
        speak(msgText);
        return;
      }

      setLoading(true);
      try {
        const res = await askMunimji(shop.id, query);
        const replyText = res.reply || 'જવાબ મળ્યો.';
        const spotlightSteps =
          res.data?.spotlight_steps || res.spotlight_steps || [];

        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            sender: 'bot',
            text: replyText,
            intent: res.intent,
            spotlightSteps,
            data: res.data || {},
          },
        ]);

        speak(replyText);
      } catch (err) {
        const errText = extractApiError(
          err,
          'માફ કરશો, મુનીમજી સાથે વાત થઈ શકી નહીં.',
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            sender: 'bot',
            text: errText,
            isError: true,
          },
        ]);
        speak(errText);
      } finally {
        setLoading(false);
      }
    },
    [loading, shop?.id, onClose, onStartTutorial, setVoiceError, speak],
  );

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    sendQuery(input);
  };

  const handleMicToggle = () => {
    toggleListening((spokenText) => {
      setInput(spokenText);
      sendQuery(spokenText);
    });
  };

  const handleNavigateRoute = (route) => {
    stopSpeaking();
    onClose?.();
    if (route) navigate(route);
  };

  const handleLaunchSpotlight = () => {
    stopSpeaking();
    onClose?.();
    onStartTutorial?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="મુનીમજી સહાયક"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 sm:items-center sm:p-4"
    >
      <div className="flex h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-slate-50 shadow-2xl sm:h-[82vh] sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-amber-400 px-5 py-4 text-slate-950">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-950 text-amber-400">
              <Bot className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold leading-tight">ડિજિટલ મુનીમજી</h2>
              <p className="text-xs font-bold text-slate-800">
                {isSpeaking
                  ? '🔊 મુનીમજી બોલી રહ્યા છે...'
                  : 'તમારી દુકાનનો સ્માર્ટ ગુજરાતી સહાયક'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {ttsSupported && (
              <button
                type="button"
                onClick={toggleTts}
                aria-label={ttsEnabled ? 'અવાજ બંધ કરો' : 'અવાજ ચાલુ કરો'}
                title={ttsEnabled ? 'અવાજ ચાલુ છે' : 'અવાજ બંધ છે'}
                className={`flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-extrabold transition ${
                  ttsEnabled
                    ? 'bg-slate-950 text-amber-400 shadow-xs'
                    : 'bg-slate-950/15 text-slate-900'
                }`}
              >
                {ttsEnabled ? (
                  <>
                    <Volume2 className={`h-4 w-4 ${isSpeaking ? 'animate-pulse' : ''}`} />
                    <span className="hidden sm:inline">અવાજ ચાલુ</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="h-4 w-4" />
                    <span className="hidden sm:inline">અવાજ બંધ</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                stopListening();
                stopSpeaking();
                onClose?.();
              }}
              aria-label="ચેટ બંધ કરો"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/10 text-slate-950 hover:bg-slate-950/20"
            >
              <X className="h-6 w-6" />
            </button>
          </div>
        </div>

        {/* 5 One-Tap Quick-Question Chips */}
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-3">
          <p className="mb-2 flex items-center gap-1 text-xs font-extrabold text-amber-900">
            <Sparkles className="h-3.5 w-3.5" />
            <span>એક ક્લિકમાં પૂછો:</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={loading}
                onClick={() => sendQuery(chip)}
                className="min-h-[38px] rounded-full border border-amber-300 bg-white px-3.5 py-1.5 text-sm font-bold text-slate-900 shadow-xs transition hover:bg-amber-100 active:scale-95 disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.sender === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[88%] whitespace-pre-line rounded-2xl px-4 py-3 text-sm font-semibold leading-relaxed shadow-xs ${
                  msg.sender === 'user'
                    ? 'rounded-br-sm bg-slate-900 text-white'
                    : msg.isError
                      ? 'rounded-bl-sm border border-red-200 bg-red-50 text-red-900'
                      : 'rounded-bl-sm border border-slate-200 bg-white text-slate-900'
                }`}
              >
                {msg.text}

                {msg.sender === 'bot' && ttsSupported && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-1.5">
                    <button
                      type="button"
                      onClick={() => speak(msg.text, { force: true })}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>સાંભળો</span>
                    </button>

                    {msg.intent === 'INTENT_GUIDE' && (
                      <button
                        type="button"
                        onClick={handleLaunchSpotlight}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-extrabold text-amber-400"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>લાઇવ ટ્યુટોરિયલ જુઓ</span>
                      </button>
                    )}
                  </div>
                )}

                {Array.isArray(msg.spotlightSteps) && msg.spotlightSteps.length > 0 && (
                  <div className="mt-3 space-y-2 border-t border-slate-200 pt-2.5">
                    {msg.spotlightSteps.map((step) => (
                      <button
                        key={step.step}
                        type="button"
                        onClick={() => handleNavigateRoute(step.route)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-left text-xs font-bold text-slate-900 hover:bg-amber-100"
                      >
                        <div>
                          <div className="text-amber-900">
                            {step.step}. {step.title}
                          </div>
                          <div className="mt-0.5 font-medium text-slate-700">
                            {step.instruction}
                          </div>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-amber-800" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex items-start">
              <div className="rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-500">
                મુનીમજી હિસાબ જોઈ રહ્યા છે...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Live Listening Status or Voice Error */}
        {(isListening || voiceError) && (
          <div
            className={`border-t px-4 py-2 text-xs font-extrabold ${
              isListening
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            {isListening ? (
              <span>
                🎙️ ગુજરાતીમાં બોલો... {interimTranscript ? `"${interimTranscript}"` : 'સાંભળી રહ્યો છું...'}
              </span>
            ) : (
              <span>⚠️ {voiceError}</span>
            )}
          </div>
        )}

        {/* Input Form + Pulsing Gujarati Voice Mic */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-slate-200 bg-white p-3"
        >
          <button
            type="button"
            onClick={handleMicToggle}
            disabled={loading}
            aria-label={isListening ? 'માઇક બંધ કરો' : 'ગુજરાતીમાં બોલો'}
            title={
              sttSupported
                ? 'ગુજરાતીમાં બોલીને પૂછો'
                : 'વૉઇસ સપોર્ટ ઉપલબ્ધ નથી'
            }
            className={`flex min-h-[50px] min-w-[50px] items-center justify-center rounded-2xl transition active:scale-95 disabled:opacity-40 ${
              isListening
                ? 'animate-pulse bg-red-600 text-white ring-4 ring-red-200 shadow-lg'
                : 'border-2 border-amber-300 bg-amber-100 text-slate-900 hover:bg-amber-200'
            }`}
          >
            {isListening ? (
              <MicOff className="h-5 w-5" />
            ) : (
              <Mic className="h-5 w-5" />
            )}
          </button>

          <input
            type="text"
            value={isListening && interimTranscript ? interimTranscript : input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="બોલો કે લખો (દા.ત. આજનો નફો)"
            className="min-h-[50px] flex-1 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3.5 text-base font-semibold text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="મોકલો"
            className="flex min-h-[50px] min-w-[52px] items-center justify-center rounded-2xl bg-slate-900 px-3.5 text-amber-400 shadow active:scale-95 disabled:opacity-40"
          >
            <Send className="h-5 w-5" />
          </button>
        </form>
      </div>
    </div>
  );
}
