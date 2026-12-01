// Realtime 엔진의 조건표 요청: /api/live/plan 응답·실패·시간 초과 뒤에 도구 결과를 보내고 말을 시킨다. 연결과 서버는 가짜다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRealtimeEngine, PLAN_WAIT_MS } from "@/lib/liveRealtimeEngine";
import { PLAN_TIMEOUT_MS } from "@/lib/livePlanner";

type Sent = { type: string; item?: { type: string; call_id: string; output: string } };

function setup(plan: () => Promise<Response>) {
  const sent: Sent[] = [];
  const planBodies: unknown[] = [];
  const channel = {
    readyState: "open",
    send: (data: string) => sent.push(JSON.parse(data) as Sent),
    close: () => undefined,
    onopen: null as null | (() => void),
    onmessage: null as null | ((e: { data: string }) => void),
    onclose: null,
  };
  const peer = {
    connectionState: "connected",
    addTransceiver: () => ({ sender: {} }),
    createDataChannel: () => channel,
    createOffer: async () => ({ sdp: "v=0" }),
    setLocalDescription: async () => undefined,
    setRemoteDescription: async () => { queueMicrotask(() => channel.onopen?.()); },
    close: () => undefined,
  };
  const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const path = String(url);
    if (path.startsWith("/api/live/call")) {
      return Response.json({ engine: "realtime", sdp: "v=0", callId: "rtc_1", maxSessionSec: 270, warnBeforeSec: 60, maxTurns: 30 });
    }
    if (path === "/api/live/plan") {
      planBodies.push(JSON.parse(String(init?.body)));
      return plan();
    }
    return Response.json({ ok: true });
  });
  const engine = createRealtimeEngine({
    fetchFn: fetchFn as unknown as typeof fetch,
    createPeer: () => peer as unknown as RTCPeerConnection,
    createAudio: () => ({ pause: () => undefined }) as unknown as HTMLAudioElement,
  });
  const askPlan = () => channel.onmessage?.({
    data: JSON.stringify({
      type: "response.done",
      response: {
        status: "completed",
        output: [{ type: "function_call", name: "plan_conditions", call_id: "p1", arguments: JSON.stringify({ product: "노트북", heard: "", brand: "", budget: "" }) }],
      },
    }),
  });
  const start = () => engine.start({ cid: "c", history: [], rate: "normal", deferMic: true, signal: new AbortController().signal });
  const outputs = () => sent.flatMap((s) => (s.item?.type === "function_call_output" ? [JSON.parse(s.item.output) as { next?: { id: string } }] : []));
  const creates = () => sent.filter((s) => s.type === "response.create").length;
  return { engine, start, askPlan, outputs, creates, planBodies };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("Realtime 엔진의 조건표 요청", () => {
  it("받은 조건표의 첫 질문을 보내고 말을 시킨다", async () => {
    const h = setup(async () => Response.json({
      plan: { digital: true, conditions: [{ id: "usage", label: "주된 용도", question: "어디에 쓰실 거예요?", why: "", answer: "" }] },
    }));
    await h.start();
    h.askPlan();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.planBodies).toEqual([{ mode: "initial", product: "노트북", heard: "" }]);
    expect(h.outputs()[0]?.next?.id).toBe("usage");
    expect(h.creates()).toBe(1);
    h.engine.close();
  });

  it.each([
    ["HTTP 오류", async () => new Response("x", { status: 500 })],
    ["연결 실패", async () => { throw new Error("offline"); }],
    ["plan null", async () => Response.json({ plan: null, reason: "upstream" })],
  ] as const)("%s면 기본 조건표로 이어 간다", async (_name, plan) => {
    const h = setup(plan);
    await h.start();
    h.askPlan();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.outputs()[0]?.next?.id).toBe("usage");
    expect(h.creates()).toBe(1);
    h.engine.close();
  });

  it("응답이 없으면 PLAN_WAIT_MS 뒤에 기본 조건표로 이어 간다", async () => {
    const h = setup(() => new Promise<Response>(() => undefined));
    await h.start();
    h.askPlan();
    await vi.advanceTimersByTimeAsync(PLAN_WAIT_MS - 1);
    expect(h.outputs()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.outputs()).toHaveLength(1);
    expect(h.creates()).toBe(1);
    h.engine.close();
  });

  it("닫은 뒤에 온 조건표는 아무것도 보내지 않는다", async () => {
    const h = setup(() => new Promise<Response>(() => undefined));
    await h.start();
    h.askPlan();
    h.engine.close();
    await vi.advanceTimersByTimeAsync(PLAN_WAIT_MS);
    expect(h.outputs()).toEqual([]);
  });

  it("화면의 기다림은 서버의 모델 시간 제한보다 길고, 상태 기계의 생각 시간 제한(30초)보다 짧다", () => {
    expect(PLAN_WAIT_MS).toBeGreaterThan(PLAN_TIMEOUT_MS);
    expect(PLAN_WAIT_MS).toBeLessThan(30_000);
  });
});
