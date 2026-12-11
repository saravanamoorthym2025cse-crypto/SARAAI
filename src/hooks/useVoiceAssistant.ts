import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getAuthToken } from '../services/api.ts';
import type { ToolActionLog } from '../types/index.ts';

export type VoiceMode = 'standard' | 'live';
export type AssistantVoiceState = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface VoiceTurnEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mode: VoiceMode;
  timestamp: string;
  toolActions?: ToolActionLog[];
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function float32ToPcmBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function pcmBase64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export function useVoiceAssistant(options: {
  speechSpeed: number;
  voiceName: string;
  onToolAction?: (log: ToolActionLog) => void;
  onError?: (msg: string) => void;
}) {
  const [mode, setMode] = useState<VoiceMode>('standard');
  const [voiceState, setVoiceState] = useState<AssistantVoiceState>('idle');
  const [muted, setMuted] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [history, setHistory] = useState<VoiceTurnEntry[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);

  const amplitudeRef = useRef<number>(0);
  const mutedRef = useRef<boolean>(false);
  const speedRef = useRef<number>(options.speechSpeed || 1.0);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  // Live API WebSocket & AudioContexts
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  useEffect(() => {
    mutedRef.current = muted;
    if (audioElRef.current) {
      audioElRef.current.muted = muted;
    }
    if (muted) {
      window.speechSynthesis?.cancel();
    }
  }, [muted]);

  useEffect(() => {
    speedRef.current = options.speechSpeed || 1.0;
    if (audioElRef.current) {
      audioElRef.current.playbackRate = speedRef.current;
    }
  }, [options.speechSpeed]);

  const stopPlayback = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    window.speechSynthesis?.cancel();
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    amplitudeRef.current = 0;
  }, []);

  const speakFallbackBrowser = useCallback((text: string) => {
    if (mutedRef.current || !('speechSynthesis' in window)) {
      setVoiceState('idle');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = speedRef.current;
    utterance.onstart = () => {
      setVoiceState('speaking');
      amplitudeRef.current = 0.55;
    };
    utterance.onend = () => {
      amplitudeRef.current = 0;
      setVoiceState('idle');
    };
    utterance.onerror = () => {
      amplitudeRef.current = 0;
      setVoiceState('idle');
    };
    window.speechSynthesis.speak(utterance);
  }, []);

  const playWavResponse = useCallback(
    (audioBase64: string | null, fallbackText: string) => {
      if (mutedRef.current) {
        setVoiceState('idle');
        return;
      }
      if (!audioBase64) {
        speakFallbackBrowser(fallbackText);
        return;
      }
      stopPlayback();
      const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
      audio.playbackRate = speedRef.current;
      audioElRef.current = audio;

      audio.onplay = () => {
        setVoiceState('speaking');
        amplitudeRef.current = 0.65;
      };
      audio.onended = () => {
        amplitudeRef.current = 0;
        setVoiceState('idle');
        audioElRef.current = null;
      };
      audio.onerror = () => {
        speakFallbackBrowser(fallbackText);
      };
      void audio.play().catch(() => {
        speakFallbackBrowser(fallbackText);
      });
    },
    [speakFallbackBrowser, stopPlayback]
  );

  const sendStandardVoiceTurn = useCallback(
    async (payload: { transcript?: string; audioBase64?: string; mimeType?: string }) => {
      setVoiceState('thinking');
      try {
        const res = await api.ai.voiceTurn({
          conversationId,
          ...payload,
          includeTts: !mutedRef.current,
        });
        setConversationId(res.conversationId);
        if (res.toolActions?.length) {
          res.toolActions.forEach((log) => options.onToolAction?.(log));
        }
        setHistory((prev) => [
          ...prev,
          {
            id: `${Date.now()}-u`,
            role: 'user',
            text: res.transcript,
            mode: 'standard',
            timestamp: new Date().toISOString(),
          },
          {
            id: `${Date.now()}-a`,
            role: 'assistant',
            text: res.reply,
            mode: 'standard',
            timestamp: new Date().toISOString(),
            toolActions: res.toolActions,
          },
        ]);
        playWavResponse(res.audioBase64, res.reply);
      } catch (err) {
        setVoiceState('idle');
        options.onError?.(err instanceof Error ? err.message : 'Voice processing failed.');
      }
    },
    [conversationId, options, playWavResponse]
  );

  const stopLiveSession = useCallback(() => {
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    stopPlayback();
    setLiveConnected(false);
    setVoiceState('idle');
    setInterimTranscript('');
  }, [stopPlayback]);

  const startLiveSession = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      options.onError?.('Please sign in to start a Live Voice session.');
      return;
    }

    stopLiveSession();
    setVoiceState('thinking');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({ token });
      if (conversationId) qs.set('conversationId', conversationId);

      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live?${qs.toString()}`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          type: string;
          conversationId?: string;
          data?: string;
          text?: string;
          state?: string;
          message?: string;
          log?: ToolActionLog;
        };

        if (msg.type === 'ready') {
          setLiveConnected(true);
          setVoiceState('listening');
          if (msg.conversationId) setConversationId(msg.conversationId);
        } else if (msg.type === 'audio' && msg.data && outputCtxRef.current && !mutedRef.current) {
          setVoiceState('speaking');
          const float32 = pcmBase64ToFloat32(msg.data);
          const ctx = outputCtxRef.current;
          const buffer = ctx.createBuffer(1, float32.length, 24000);
          buffer.getChannelData(0).set(float32);

          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.connect(ctx.destination);

          const now = ctx.currentTime;
          const startAt = Math.max(now, nextStartTimeRef.current);
          src.start(startAt);
          nextStartTimeRef.current = startAt + buffer.duration;

          activeSourcesRef.current.add(src);
          amplitudeRef.current = 0.7;
          src.onended = () => {
            activeSourcesRef.current.delete(src);
            if (activeSourcesRef.current.size === 0) {
              amplitudeRef.current = 0.15;
              setVoiceState('listening');
            }
          };
        } else if (msg.type === 'interrupted') {
          for (const src of activeSourcesRef.current) {
            try {
              src.stop();
            } catch {
              // ignore
            }
          }
          activeSourcesRef.current.clear();
          nextStartTimeRef.current = 0;
          setVoiceState('listening');
        } else if (msg.type === 'inputTranscript' && msg.text) {
          setInterimTranscript(msg.text);
          setHistory((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'user' && last.mode === 'live' && Date.now() - new Date(last.timestamp).getTime() < 5000) {
              return [...prev.slice(0, -1), { ...last, text: last.text + msg.text }];
            }
            return [
              ...prev,
              {
                id: `${Date.now()}-lu`,
                role: 'user',
                text: msg.text!,
                mode: 'live',
                timestamp: new Date().toISOString(),
              },
            ];
          });
        } else if (msg.type === 'outputTranscript' && msg.text) {
          setHistory((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'assistant' && last.mode === 'live' && Date.now() - new Date(last.timestamp).getTime() < 8000) {
              return [...prev.slice(0, -1), { ...last, text: last.text + msg.text }];
            }
            return [
              ...prev,
              {
                id: `${Date.now()}-la`,
                role: 'assistant',
                text: msg.text!,
                mode: 'live',
                timestamp: new Date().toISOString(),
              },
            ];
          });
        } else if (msg.type === 'toolAction' && msg.log) {
          options.onToolAction?.(msg.log);
        } else if (msg.type === 'error') {
          options.onError?.(msg.message || 'Live voice connection error');
          stopLiveSession();
        } else if (msg.type === 'closed') {
          setLiveConnected(false);
          setVoiceState('idle');
        }
      };

      ws.onerror = () => {
        options.onError?.('Live Voice WebSocket failed. Falling back to Standard Voice mode.');
        stopLiveSession();
        setMode('standard');
      };

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      source.connect(processor);
      processor.connect(inputCtx.destination);

      processor.onaudioprocess = (e) => {
        const channel = e.inputBuffer.getChannelData(0);
        let peak = 0;
        for (let i = 0; i < channel.length; i++) {
          const abs = Math.abs(channel[i]);
          if (abs > peak) peak = abs;
        }
        if (activeSourcesRef.current.size === 0) {
          amplitudeRef.current = Math.min(1, peak * 3.5);
        }
        if (ws.readyState === WebSocket.OPEN && !mutedRef.current) {
          ws.send(JSON.stringify({ audio: float32ToPcmBase64(channel) }));
        }
      };
    } catch (err) {
      stopLiveSession();
      options.onError?.(
        err instanceof Error ? err.message : 'Microphone access is required for Live Voice mode.'
      );
    }
  }, [conversationId, options, stopLiveSession]);

  const startStandardListening = useCallback(async () => {
    stopPlayback();
    setInterimTranscript('');

    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;

    if (SpeechRecCtor) {
      const recognition = new SpeechRecCtor();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      let finalTranscript = '';
      setVoiceState('listening');
      amplitudeRef.current = 0.45;

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || '';
          if (res.isFinal) finalTranscript += text + ' ';
          else interim += text;
        }
        setInterimTranscript((finalTranscript + interim).trim());
      };

      recognition.onerror = (ev) => {
        amplitudeRef.current = 0;
        setVoiceState('idle');
        if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
          options.onError?.(`Speech recognition error: ${ev.error}`);
        }
      };

      recognition.onend = () => {
        amplitudeRef.current = 0;
        recognitionRef.current = null;
        const clean = finalTranscript.trim();
        setInterimTranscript('');
        if (clean) {
          void sendStandardVoiceTurn({ transcript: clean });
        } else {
          setVoiceState('idle');
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      return;
    }

    // Fallback: record audio via MediaRecorder and transcribe server-side with Gemini
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      mediaRecorderRef.current = recorder;
      setVoiceState('listening');
      amplitudeRef.current = 0.5;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        amplitudeRef.current = 0;
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const resultStr = String(reader.result || '');
          const base64 = resultStr.split(',')[1] || '';
          if (base64) {
            void sendStandardVoiceTurn({ audioBase64: base64, mimeType: blob.type });
          } else {
            setVoiceState('idle');
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
    } catch (err) {
      setVoiceState('idle');
      options.onError?.(err instanceof Error ? err.message : 'Unable to access microphone.');
    }
  }, [options, sendStandardVoiceTurn, stopPlayback]);

  const stopListeningOrSpeaking = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
    }
    if (mode === 'live') {
      stopLiveSession();
    } else {
      stopPlayback();
      setVoiceState('idle');
    }
  }, [mode, stopLiveSession, stopPlayback]);

  const toggleVoice = useCallback(() => {
    if (mode === 'live') {
      if (liveConnected) {
        stopLiveSession();
      } else {
        void startLiveSession();
      }
      return;
    }

    if (voiceState === 'listening' || voiceState === 'speaking') {
      stopListeningOrSpeaking();
    } else if (voiceState === 'idle') {
      void startStandardListening();
    }
  }, [
    liveConnected,
    mode,
    startLiveSession,
    startStandardListening,
    stopListeningOrSpeaking,
    stopLiveSession,
    voiceState,
  ]);

  const speakText = useCallback(
    async (text: string) => {
      if (mutedRef.current) return;
      await sendStandardVoiceTurn({ transcript: `Read this aloud naturally: ${text}` });
    },
    [sendStandardVoiceTurn]
  );

  useEffect(() => {
    return () => {
      stopLiveSession();
      stopPlayback();
    };
  }, [stopLiveSession, stopPlayback]);

  return {
    mode,
    setMode,
    voiceState,
    muted,
    setMuted,
    liveConnected,
    interimTranscript,
    history,
    amplitudeRef,
    toggleVoice,
    stopListeningOrSpeaking,
    sendStandardVoiceTurn,
    speakText,
    stopPlayback,
    speakFallbackBrowser,
  };
}
