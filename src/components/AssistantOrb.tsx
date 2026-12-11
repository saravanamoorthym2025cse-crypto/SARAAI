import { useEffect, useRef, type MutableRefObject } from 'react';
import { Mic, MicOff, Square } from 'lucide-react';
import type { AssistantVoiceState } from '../hooks/useVoiceAssistant.ts';

interface AssistantOrbProps {
  state: AssistantVoiceState;
  amplitudeRef: MutableRefObject<number>;
  size?: 'md' | 'lg';
  accentColor?: 'blue' | 'purple';
  assistantName?: string;
  onToggle?: () => void;
  showWaveform?: boolean;
}

export function AssistantOrb({
  state,
  amplitudeRef,
  size = 'md',
  accentColor = 'blue',
  assistantName = 'SARA',
  onToggle,
  showWaveform = true,
}: AssistantOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const dimension = size === 'lg' ? 220 : 148;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = dimension * dpr;
    canvas.height = dimension * dpr;
    ctx.scale(dpr, dpr);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frameId = 0;
    let phase = 0;

    const primaryRgb = accentColor === 'purple' ? '139, 92, 246' : '59, 130, 246';
    const secondaryRgb = accentColor === 'purple' ? '59, 130, 246' : '139, 92, 246';

    const render = () => {
      ctx.clearRect(0, 0, dimension, dimension);
      const cx = dimension / 2;
      const cy = dimension / 2;
      const amp = Math.max(0.05, amplitudeRef.current || 0);
      const speed = state === 'speaking' ? 0.065 : state === 'thinking' ? 0.08 : state === 'listening' ? 0.045 : 0.015;
      if (!reducedMotion) phase += speed;

      // Ambient outer glow
      const baseRadius = dimension * 0.28;
      const pulse = state === 'idle' ? Math.sin(phase) * 2 : Math.sin(phase * 1.8) * (4 + amp * 10);
      const r = baseRadius + pulse;

      const glow = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, dimension * 0.48);
      glow.addColorStop(0, `rgba(${primaryRgb}, ${state === 'idle' ? 0.22 : 0.45})`);
      glow.addColorStop(0.55, `rgba(${secondaryRgb}, ${state === 'idle' ? 0.09 : 0.2})`);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, dimension * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Concentric harmonic orbital rings
      const rings = 3;
      for (let i = 0; i < rings; i++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(phase * (i % 2 === 0 ? 1 : -1) * (0.4 + i * 0.25));
        ctx.strokeStyle =
          i === 0
            ? `rgba(${primaryRgb}, ${state === 'idle' ? 0.38 : 0.72})`
            : `rgba(${secondaryRgb}, ${state === 'idle' ? 0.22 : 0.5})`;
        ctx.lineWidth = i === 0 ? 1.5 : 1;
        ctx.setLineDash(i === 1 ? [10, 8] : i === 2 ? [3, 6] : []);
        const ringR = r + 10 + i * (size === 'lg' ? 14 : 9) + (state !== 'idle' ? amp * 6 : 0);
        ctx.beginPath();
        ctx.ellipse(0, 0, ringR, ringR * (0.94 + Math.sin(phase + i) * 0.04), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Core iris sphere
      const coreGrad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
      coreGrad.addColorStop(0, `rgba(224, 242, 254, ${state === 'idle' ? 0.65 : 0.92})`);
      coreGrad.addColorStop(0.45, `rgba(${primaryRgb}, 0.85)`);
      coreGrad.addColorStop(1, `rgba(${secondaryRgb}, 0.35)`);
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
      ctx.fill();

      frameId = requestAnimationFrame(render);
    };

    frameId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frameId);
  }, [accentColor, amplitudeRef, dimension, size, state]);

  useEffect(() => {
    if (!showWaveform) return;
    const waveCanvas = waveCanvasRef.current;
    if (!waveCanvas) return;
    const ctx = waveCanvas.getContext('2d');
    if (!ctx) return;

    const width = size === 'lg' ? 320 : 220;
    const height = 40;
    const dpr = window.devicePixelRatio || 1;
    waveCanvas.width = width * dpr;
    waveCanvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    let frameId = 0;
    let t = 0;
    const bars = 32;

    const drawWave = () => {
      ctx.clearRect(0, 0, width, height);
      t += state === 'idle' ? 0.03 : 0.12;
      const amp = state === 'idle' ? 0.08 : Math.max(0.22, amplitudeRef.current || 0.35);
      const barWidth = 3;
      const gap = (width - bars * barWidth) / (bars - 1);

      for (let i = 0; i < bars; i++) {
        const norm = Math.sin((i / bars) * Math.PI);
        const oscillation = Math.abs(Math.sin(t + i * 0.42)) * 0.65 + Math.abs(Math.cos(t * 0.7 - i * 0.25)) * 0.35;
        const barH = Math.max(3, norm * oscillation * amp * (height - 4));
        const x = i * (barWidth + gap);
        const y = (height - barH) / 2;

        ctx.fillStyle =
          state === 'speaking'
            ? 'rgba(139, 92, 246, 0.85)'
            : state === 'listening'
              ? 'rgba(59, 130, 246, 0.9)'
              : state === 'thinking'
                ? 'rgba(99, 102, 241, 0.75)'
                : 'rgba(148, 163, 184, 0.35)';

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 2);
        ctx.fill();
      }
      frameId = requestAnimationFrame(drawWave);
    };

    frameId = requestAnimationFrame(drawWave);
    return () => cancelAnimationFrame(frameId);
  }, [amplitudeRef, showWaveform, size, state]);

  const stateLabel =
    state === 'listening'
      ? 'Listening'
      : state === 'thinking'
        ? 'Reasoning'
        : state === 'speaking'
          ? `${assistantName} Speaking`
          : 'Ready';

  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={onToggle}
        aria-label={state === 'idle' ? 'Activate voice assistant' : 'Stop voice assistant'}
        className="group relative flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-transform duration-200 active:scale-[0.98]"
        style={{ width: dimension, height: dimension }}
      >
        <canvas
          ref={canvasRef}
          style={{ width: dimension, height: dimension }}
          className="pointer-events-none"
        />
        <span className="absolute flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 text-white backdrop-blur-md border border-white/15 transition-colors group-hover:bg-blue-600/80">
          {state === 'idle' ? (
            <Mic className="h-5 w-5" />
          ) : state === 'listening' ? (
            <Square className="h-4 w-4 fill-current" />
          ) : (
            <MicOff className="h-5 w-5" />
          )}
        </span>
      </button>

      {showWaveform && (
        <div className="flex flex-col items-center gap-1.5">
          <canvas
            ref={waveCanvasRef}
            style={{ width: size === 'lg' ? 320 : 220, height: 40 }}
            className="pointer-events-none"
          />
          <span className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">
            {stateLabel}
          </span>
        </div>
      )}
    </div>
  );
}
