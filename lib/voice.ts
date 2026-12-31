'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import type { Lang } from './translations';

type DictationState = 'idle' | 'listening' | 'processing' | 'done' | 'error' | 'unsupported' | 'denied';

const langMap: Record<Lang, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  gu: 'gu-IN',
};

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
}

interface SpeechRecognitionEvent {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionResultList {
  length: number;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  [index: number]: { transcript: string };
}

interface SpeechRecognitionErrorEvent {
  error: string;
}

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function useVoiceDictation(lang: Lang) {
  const [state, setState] = useState<DictationState>('idle');
  const [transcript, setTranscript] = useState('');
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const [isSupported, setIsSupported] = useState(false);

  useEffect(() => {
    setIsSupported(!!getSpeechRecognition());
  }, []);

  const start = useCallback((existingText: string) => {
    const SR = getSpeechRecognition();
    if (!SR) { setState('unsupported'); return; }

    const recognition = new SR();
    recognition.lang = langMap[lang];
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onstart = () => setState('listening');

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      setState('processing');
      let interim = '';
      let final = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          final += result[0].transcript;
        } else {
          interim += result[0].transcript;
        }
      }
      const combined = existingText
        ? existingText + (existingText.endsWith(' ') ? '' : ' ') + (final || interim)
        : final || interim;
      setTranscript(combined);
    };

    recognition.onend = () => setState('done');

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error === 'not-allowed') setState('denied');
      else setState('error');
    };

    try { recognition.start(); } catch { setState('error'); }
  }, [lang]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    setState('done');
  }, []);

  const reset = useCallback(() => {
    recognitionRef.current?.abort();
    setState('idle');
    setTranscript('');
  }, []);

  return { state, transcript, isSupported, start, stop, reset, setTranscript };
}

type RecordingState = 'idle' | 'recording' | 'stopped' | 'error';
type RecorderError = 'denied' | 'unsupported' | 'insecure' | 'notfound' | 'error';

function pickAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', ''];
  for (const type of candidates) {
    if (type === '') {
      // Some browsers accept no mimeType at all and pick their default
      try { new MediaRecorder(new MediaStream()); return undefined; } catch { continue; }
    }
    try { if (MediaRecorder.isTypeSupported(type)) return type; } catch { continue; }
  }
  return undefined;
}

function recorderErrorMessage(error: RecorderError): string {
  switch (error) {
    case 'denied': return 'Microphone access was denied. Allow microphone access in your browser settings, or type your response instead.';
    case 'unsupported': return 'Voice recording is not supported on this browser. Please type your response.';
    case 'insecure': return 'Voice recording requires a secure (HTTPS) connection.';
    case 'notfound': return 'No microphone was found on this device.';
    default: return 'Microphone error. Please type your response.';
  }
}

function isMediaRecorderSupported(): boolean {
  return typeof navigator !== 'undefined'
    && !!navigator.mediaDevices?.getUserMedia
    && typeof MediaRecorder !== 'undefined';
}

export function useVoiceRecorder() {
  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [errorKind, setErrorKind] = useState<RecorderError | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const start = useCallback(async () => {
    setErrorKind(null);
    if (!isMediaRecorderSupported()) {
      setErrorKind('unsupported');
      setRecordingState('error');
      return;
    }
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setErrorKind('insecure');
      setRecordingState('error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;

      const mimeType = pickAudioMimeType();
      let mediaRecorder: MediaRecorder;
      try {
        mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      } catch {
        mediaRecorder = new MediaRecorder(stream);
      }
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];
      startTimeRef.current = Date.now();

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const type = mediaRecorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        const url = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioUrl(url);
        setRecordingState('stopped');
        stopStream();
        if (timerRef.current) clearInterval(timerRef.current);
      };

      mediaRecorder.onerror = () => {
        setErrorKind('error');
        setRecordingState('error');
        stopStream();
        if (timerRef.current) clearInterval(timerRef.current);
      };

      mediaRecorder.start(100);
      setRecordingState('recording');

      timerRef.current = setInterval(() => {
        setDuration(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 1000);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') setErrorKind('denied');
      else if (name === 'NotFoundError' || name === 'OverconstrainedError') setErrorKind('notfound');
      else setErrorKind('error');
      setRecordingState('error');
      stopStream();
    }
  }, []);

  const stop = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopStream();
      if (timerRef.current) clearInterval(timerRef.current);
    }
  }, []);

  const clear = useCallback(() => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioBlob(null);
    setAudioUrl(null);
    setDuration(0);
    setErrorKind(null);
    setRecordingState('idle');
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      stopStream();
      if (timerRef.current) clearInterval(timerRef.current);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const errorMessage = errorKind ? recorderErrorMessage(errorKind) : null;

  return { recordingState, errorKind, errorMessage, audioBlob, audioUrl, duration, start, stop, clear };
}
