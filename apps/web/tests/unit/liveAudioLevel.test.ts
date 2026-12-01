import { afterEach, describe, expect, it } from "vitest";
import {
  createLevelMeter, levelFromRms, liveStream, onLiveStreams, publishLiveStream, smoothLevel,
} from "@/lib/liveAudioLevel";

// 오브 크기 측정기(2026-11-30 이용자 결정: 공 크기를 실제 소리 크기에 맞춤).

function fakeStream(opts: { enabled?: boolean; readyState?: string; tracks?: number } = {}): MediaStream {
  const track = { enabled: opts.enabled ?? true, readyState: opts.readyState ?? "live" };
  const tracks = Array.from({ length: opts.tracks ?? 1 }, () => track);
  return { getAudioTracks: () => tracks } as unknown as MediaStream;
}

/** 진폭 amp인 사각파를 돌려주는 가짜 AudioContext. RMS는 amp다. */
function fakeWindow(amp: number, log: string[] = []): Window {
  class FakeCtx {
    state = "suspended";
    resume() { this.state = "running"; log.push("resume"); return Promise.resolve(); }
    close() { log.push("close"); return Promise.resolve(); }
    createMediaStreamSource() { return { connect: () => log.push("connect"), disconnect: () => log.push("disconnect") }; }
    createAnalyser() {
      return {
        fftSize: 0,
        getFloatTimeDomainData(buf: Float32Array) { for (let k = 0; k < buf.length; k++) buf[k] = k % 2 === 0 ? amp : -amp; },
      };
    }
  }
  return { AudioContext: FakeCtx } as unknown as Window;
}

afterEach(() => {
  publishLiveStream("mic", null);
  publishLiveStream("ai", null);
});

describe("levelFromRms", () => {
  it("잡음 바닥 아래는 0, 큰 말소리는 1에서 멈춘다", () => {
    expect(levelFromRms(0)).toBe(0);
    expect(levelFromRms(0.01)).toBe(0);
    expect(levelFromRms(Number.NaN)).toBe(0);
    expect(levelFromRms(0.5)).toBe(1);
    const mid = levelFromRms(0.08);
    expect(mid).toBeGreaterThan(0.3);
    expect(mid).toBeLessThan(0.7);
  });
});

describe("smoothLevel", () => {
  it("커질 때는 빠르게, 작아질 때는 천천히 따라가고 아주 작으면 0이 된다", () => {
    const up = smoothLevel(0, 1);
    const down = smoothLevel(1, 0);
    expect(up).toBeGreaterThan(1 - down);   // 오르는 폭이 내리는 폭보다 크다
    expect(smoothLevel(0.001, 0)).toBe(0);
  });
});

describe("publishLiveStream", () => {
  it("바뀔 때만 알리고, 같은 스트림을 다시 알리면 조용하다", () => {
    let n = 0;
    const off = onLiveStreams(() => { n += 1; });
    const s = fakeStream();
    publishLiveStream("ai", s);
    publishLiveStream("ai", s);
    expect(n).toBe(1);
    expect(liveStream("ai")).toBe(s);
    publishLiveStream("ai", null);
    expect(n).toBe(2);
    off();
    publishLiveStream("ai", s);
    expect(n).toBe(2);
  });
});

describe("createLevelMeter", () => {
  it("AudioContext가 없는 브라우저에서는 늘 0이고 던지지 않는다", () => {
    const meter = createLevelMeter({} as Window);
    publishLiveStream("mic", fakeStream());
    meter.unlock();
    expect(meter.read()).toBe(0);
    meter.dispose();
  });

  it("단추를 눌러 깨우기 전에는 재지 않는다(iOS 사용자 동작 규칙)", () => {
    const log: string[] = [];
    const meter = createLevelMeter(fakeWindow(0.3, log));
    publishLiveStream("ai", fakeStream());
    expect(meter.read()).toBe(0);
    expect(log).toEqual([]);
  });

  it("깨운 뒤에는 AI 목소리 크기를 읽고, 스피커에 잇지 않는다", async () => {
    const log: string[] = [];
    const meter = createLevelMeter(fakeWindow(0.3, log));
    meter.unlock();
    await Promise.resolve();
    publishLiveStream("ai", fakeStream());
    expect(meter.read()).toBe(1);
    expect(log.filter((l) => l === "connect")).toHaveLength(1);   // 분석 노드 하나에만 잇는다
    meter.dispose();
    expect(log).toContain("close");
  });

  it("꺼 둔 마이크(차례가 아닐 때)와 끝난 트랙은 0이다", async () => {
    const meter = createLevelMeter(fakeWindow(0.3));
    meter.unlock();
    await Promise.resolve();
    publishLiveStream("mic", fakeStream({ enabled: false }));
    expect(meter.read()).toBe(0);
    publishLiveStream("mic", fakeStream({ readyState: "ended" }));
    expect(meter.read()).toBe(0);
    publishLiveStream("mic", fakeStream());
    expect(meter.read()).toBe(1);
    meter.dispose();
  });
});
