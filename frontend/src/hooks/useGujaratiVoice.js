import { useCallback, useEffect, useRef, useState } from 'react';

const TTS_STORAGE_KEY = 'munimji_tts_enabled';

function pickBestVoice(voices, preferredLang = 'gu-IN') {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  const exactGu = voices.find((v) => v.lang?.toLowerCase() === preferredLang.toLowerCase());
  if (exactGu) return exactGu;

  const anyGu = voices.find((v) => v.lang?.toLowerCase().startsWith('gu'));
  if (anyGu) return anyGu;

  const exactHi = voices.find((v) => v.lang?.toLowerCase() === 'hi-in');
  if (exactHi) return exactHi;

  const anyHi = voices.find((v) => v.lang?.toLowerCase().startsWith('hi'));
  if (anyHi) return anyHi;

  return voices.find((v) => v.lang?.toLowerCase().includes('in')) || voices[0] || null;
}

function cleanSpeechText(text) {
  return String(text ?? '')
    .replace(/[*_`~#>]/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapRecognitionError(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'માઇકની પરવાનગી આપો (Microphone permission denied).';
    case 'no-speech':
      return 'કોઈ અવાજ સંભળાયો નહીં, ફરી બોલો.';
    case 'audio-capture':
      return 'માઇક્રોફોન મળ્યું નથી.';
    case 'network':
      return 'વૉઇસ ઓળખવા માટે ઇન્ટરનેટ જરૂરી છે.';
    default:
      return 'અવાજ સમજવામાં મુશ્કેલી આવી, ફરી પ્રયાસ કરો.';
  }
}

export default function useGujaratiVoice({
  lang = 'gu-IN',
  onTranscript,
  defaultTtsEnabled = true,
} = {}) {
  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  const sttSupported = Boolean(SpeechRecognitionCtor);
  const ttsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [voices, setVoices] = useState([]);
  const [ttsEnabled, setTtsEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem(TTS_STORAGE_KEY);
      if (saved === null) return defaultTtsEnabled;
      return saved === 'true';
    } catch {
      return defaultTtsEnabled;
    }
  });

  const recognitionRef = useRef(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  // Load TTS voices (Chrome loads voices asynchronously via voiceschanged)
  useEffect(() => {
    if (!ttsSupported) return undefined;

    const updateVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (list && list.length > 0) {
          setVoices(list);
        }
      } catch {
        // Ignore browser voice enumeration errors
      }
    };

    updateVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', updateVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', updateVoices);
    };
  }, [ttsSupported]);

  const selectedVoice = pickBestVoice(voices, lang);

  const stopSpeaking = useCallback(() => {
    if (!ttsSupported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel errors
    }
    setIsSpeaking(false);
  }, [ttsSupported]);

  const toggleTts = useCallback(() => {
    setTtsEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(TTS_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      if (!next) {
        stopSpeaking();
      }
      return next;
    });
  }, [stopSpeaking]);

  const speak = useCallback(
    (rawText, { force = false, onEnd } = {}) => {
      if (!ttsSupported) return false;
      if (!force && !ttsEnabled) return false;

      const cleaned = cleanSpeechText(rawText);
      if (!cleaned) return false;

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(cleaned);
        const voice = pickBestVoice(window.speechSynthesis.getVoices(), lang);
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang || lang;
        } else {
          utterance.lang = lang;
        }
        utterance.rate = 0.95;
        utterance.pitch = 1;

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => {
          setIsSpeaking(false);
          onEnd?.();
        };
        utterance.onerror = () => {
          setIsSpeaking(false);
        };

        window.speechSynthesis.speak(utterance);
        return true;
      } catch {
        setIsSpeaking(false);
        return false;
      }
    },
    [ttsSupported, ttsEnabled, lang],
  );

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if already ended
      }
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(
    (overrideCallback) => {
      setVoiceError('');
      if (!SpeechRecognitionCtor) {
        setVoiceError('આ બ્રાઉઝરમાં ગુજરાતી વૉઇસ સપોર્ટ ઉપલબ્ધ નથી.');
        return false;
      }

      // Stop TTS before listening so mic doesn't pick up speaker audio
      stopSpeaking();

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore abort errors
        }
      }

      const recognition = new SpeechRecognitionCtor();
      recognition.lang = lang;
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      let emittedFinal = false;

      recognition.onstart = () => {
        setIsListening(true);
        setInterimTranscript('');
      };

      recognition.onresult = (event) => {
        let interim = '';
        let finalText = '';

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalText += piece;
          } else {
            interim += piece;
          }
        }

        setInterimTranscript(interim.trim());

        const cleanFinal = finalText.trim();
        if (cleanFinal && !emittedFinal) {
          emittedFinal = true;
          setTranscript(cleanFinal);
          setInterimTranscript('');
          const handler =
            typeof overrideCallback === 'function'
              ? overrideCallback
              : onTranscriptRef.current;
          handler?.(cleanFinal);
        }
      };

      recognition.onerror = (event) => {
        if (event.error !== 'aborted') {
          setVoiceError(mapRecognitionError(event.error));
        }
        setIsListening(false);
        setInterimTranscript('');
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
        return true;
      } catch {
        setIsListening(false);
        setVoiceError('માઇક શરૂ થઈ શક્યું નથી. ફરી પ્રયાસ કરો.');
        return false;
      }
    },
    [SpeechRecognitionCtor, lang, stopSpeaking],
  );

  const toggleListening = useCallback(
    (overrideCallback) => {
      if (isListening) {
        stopListening();
      } else {
        startListening(overrideCallback);
      }
    },
    [isListening, startListening, stopListening],
  );

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore cleanup errors
        }
      }
      if (ttsSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [ttsSupported]);

  return {
    sttSupported,
    ttsSupported,
    isListening,
    isSpeaking,
    ttsEnabled,
    selectedVoiceLang: selectedVoice?.lang || null,
    transcript,
    interimTranscript,
    voiceError,
    setVoiceError,
    startListening,
    stopListening,
    toggleListening,
    speak,
    stopSpeaking,
    toggleTts,
  };
}
