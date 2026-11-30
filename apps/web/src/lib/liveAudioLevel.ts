// /live 오브가 소리 크기에 맞춰 커지게 하는 측정기. 2026-11-30 이용자 결정(오브 시안 B).
// Realtime 엔진이 마이크·AI 목소리 스트림을 여기에 알리고, 화면은 측정기로 크기(0~1)를 읽는다.
// 소리는 내보내지 않는다(분석 노드를 스피커에 잇지 않는다). 어디서든 실패하면 0을 돌려주고 오브는 상태 움직임만 보인다.
// 로그·서버로 보내는 값은 없다.

export type LevelSource = "mic" | "ai";

const streams: Record<LevelSource, MediaStream | null> = { mic: null, ai: null };
const listeners = new Set<() => void>();

/** 엔진이 스트림을 얻거나 닫을 때 부른다. null이면 그 소리를 더 재지 않는다. */
export function publishLiveStream(kind: LevelSource, stream: MediaStream | null): void {
  if (streams[kind] === stream) return;
  streams[kind] = stream;
  for (const l of [...listeners]) {
    try {
      l();
    } catch {
      // 듣는 쪽 오류가 엔진을 멈추지 않게 한다.
    }
  }
}

export function liveStream(kind: LevelSource): MediaStream | null {
  return streams[kind];
}

export function onLiveStreams(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 말소리 RMS(제곱평균제곱근)를 0~1로 바꾼다. 아주 작은 잡음은 0, 보통 말소리는 0.5~1. */
export function levelFromRms(rms: number): number {
  if (!Number.isFinite(rms) || rms <= NOISE_FLOOR) return 0;
  return Math.min(1, (rms - NOISE_FLOOR) / (FULL_RMS - NOISE_FLOOR));
}
const NOISE_FLOOR = 0.012;
const FULL_RMS = 0.16;

/** 커질 때는 빠르게, 작아질 때는 천천히 따라간다(공이 떨리지 않게). */
export function smoothLevel(prev: number, next: number): number {
  const k = next > prev ? 0.45 : 0.12;
  const v = prev + (next - prev) * k;
  return v < 0.002 ? 0 : v;
}

export interface LevelMeter {
  /** 사용자 동작(단추 누름) 안에서 불러야 iOS가 분석을 허락한다. */
  unlock(): void;
  /** 지금 들리는 소리 중 큰 쪽(마이크·AI)의 크기 0~1. */
  read(): number;
  dispose(): void;
}

type AudioCtor = typeof AudioContext;

interface Tap { stream: MediaStream; node: MediaStreamAudioSourceNode; analyser: AnalyserNode; buf: Float32Array<ArrayBuffer> }

export function createLevelMeter(win: Window): LevelMeter {
  const Ctor: AudioCtor | undefined =
    (win as unknown as { AudioContext?: AudioCtor }).AudioContext ??
    (win as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
  let ctx: AudioContext | null = null;
  let broken = false;
  const taps: Partial<Record<LevelSource, Tap>> = {};

  function ensureCtx(): AudioContext | null {
    if (broken || !Ctor) return null;
    if (!ctx) {
      try {
        ctx = new Ctor();
      } catch {
        broken = true;
        return null;
      }
    }
    return ctx;
  }

  function drop(kind: LevelSource): void {
    const t = taps[kind];
    if (!t) return;
    try { t.node.disconnect(); } catch { /* 이미 끊김 */ }
    delete taps[kind];
  }

  function tapFor(kind: LevelSource): Tap | null {
    const stream = streams[kind];
    const cur = taps[kind];
    if (cur && cur.stream === stream) return cur;
    drop(kind);
    if (!stream || stream.getAudioTracks().length === 0) return null;
    const c = ensureCtx();
    if (!c) return null;
    try {
      const node = c.createMediaStreamSource(stream);
      const analyser = c.createAnalyser();
      analyser.fftSize = 512;
      node.connect(analyser);   // 스피커(destination)에는 잇지 않는다
      const tap: Tap = { stream, node, analyser, buf: new Float32Array(analyser.fftSize) };
      taps[kind] = tap;
      return tap;
    } catch {
      return null;
    }
  }

  function levelOf(kind: LevelSource): number {
    const stream = streams[kind];
    // 꺼 둔 마이크(차례가 아닐 때)는 재지 않는다.
    if (!stream || !stream.getAudioTracks().some((t) => t.enabled && t.readyState === "live")) return 0;
    const tap = tapFor(kind);
    if (!tap) return 0;
    try {
      tap.analyser.getFloatTimeDomainData(tap.buf);
    } catch {
      return 0;
    }
    let sum = 0;
    for (let k = 0; k < tap.buf.length; k++) sum += tap.buf[k] * tap.buf[k];
    return levelFromRms(Math.sqrt(sum / tap.buf.length));
  }

  return {
    unlock() {
      const c = ensureCtx();
      if (c && c.state === "suspended") void c.resume().catch(() => undefined);
    },
    read() {
      if (broken || !ctx || ctx.state !== "running") return 0;
      return Math.max(levelOf("mic"), levelOf("ai"));
    },
    dispose() {
      drop("mic");
      drop("ai");
      if (ctx) void ctx.close().catch(() => undefined);
      ctx = null;
    },
  };
}
