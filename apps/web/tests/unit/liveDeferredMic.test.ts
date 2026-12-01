// /live 첫 안내와 마이크 나중 받기, 확인 답 끝의 '다음'(2026-11-30 실기기 기록에서 나온 이용자 요청).
import { describe, expect, it } from "vitest";
import { createInitialLive, liveStep, type LiveEffect, type LiveEvent, type LiveState } from "@/lib/liveMachine";
import { script } from "@/lib/liveScripts";
import type { LiveSlots } from "@/lib/liveEngine";

type Run = { state: LiveState; effects: LiveEffect[] };

function run(state: LiveState, ...events: LiveEvent[]): Run {
  let s = state;
  const effects: LiveEffect[] = [];
  for (const e of events) {
    const r = liveStep(s, e);
    s = r.state;
    effects.push(...r.effects);
  }
  return { state: s, effects };
}
const ofType = <T extends LiveEffect["type"]>(fx: LiveEffect[], type: T) =>
  fx.filter((f): f is Extract<LiveEffect, { type: T }> => f.type === type);
const speakEnd = (s: LiveState): LiveEvent => ({ type: "SPEAK_END", id: s.speaking as string });
const READY: LiveEvent = { type: "READY", engine: "realtime", inputMode: "voice" };

function start(o: { askName?: boolean; manual?: boolean } = {}): Run {
  const s0 = createInitialLive({
    cid: "c1", visit: "first", tts: true, speechAvailable: true, remoteVoice: true, askName: o.askName,
  });
  return run(
    s0,
    { type: "CONFIG", realtime: true, remoteVoice: true, ...(o.manual ? { advance: "manual" as const } : {}) },
    { type: "START" },
  );
}
/** 첫 안내를 다 듣고 '말하기'를 기다리는 listening. */
function afterGuide(o: { askName?: boolean; manual?: boolean } = {}): Run {
  const r = start(o);
  const g = run(r.state, READY);
  return run(g.state, speakEnd(g.state));
}

describe("Realtime 첫 안내: 마이크는 '말하기'를 누를 때 받는다", () => {
  it("시작하면 마이크 없이 연결한다(deferMic)", () => {
    const r = start();
    expect(r.state.phase).toBe("connecting");
    expect(ofType(r.effects, "ENGINE_START")).toEqual([{ type: "ENGINE_START", kind: "realtime", deferMic: true }]);
    expect(r.state.micDeferred).toBe(true);
    expect(ofType(r.effects, "TIMER_SET").some((t) => t.id === "micWait")).toBe(false);
  });

  it("성함 여쭙기가 켜져 있으면 저장 알림과 성함 질문을 합친 첫 안내를 읽는다", () => {
    const g = run(start({ askName: true }).state, READY);
    expect(ofType(g.effects, "SPEAK")).toEqual([
      { type: "SPEAK", id: "guideRealtimeVoiceName", text: script("guideRealtimeVoiceName") },
    ]);
  });

  it("성함 여쭙기가 꺼져 있으면 성함 없는 첫 안내를 읽는다", () => {
    const g = run(start().state, READY);
    expect(ofType(g.effects, "SPEAK").map((f) => f.id)).toEqual(["guideRealtimeVoice"]);
  });

  it("첫 안내가 끝나도 차례를 저절로 열지 않고 '말하기' 단추로 초점을 옮긴다", () => {
    const r = afterGuide({ manual: true });
    expect(r.state.phase).toBe("listening");
    expect(r.state.mic).toBe("off");
    expect(ofType(r.effects, "OPEN_TURN")).toHaveLength(0);
    expect(ofType(r.effects, "SPEAK").map((f) => f.id)).not.toContain("manualGuide");
    expect(ofType(r.effects, "FOCUS").at(-1)).toEqual({ type: "FOCUS", target: "main" });
  });

  it("'말하기'를 누르면 마이크를 한 번만 청한다", () => {
    const p = run(afterGuide().state, { type: "MAIN_BUTTON" }, { type: "MAIN_BUTTON" });
    expect(ofType(p.effects, "ACQUIRE_MIC")).toHaveLength(1);
    expect(ofType(p.effects, "OPEN_TURN")).toHaveLength(0);
    expect(p.state.micAsking).toBe(true);
  });

  it("안내 중에 '말하기'를 누르면 안내를 끊고 바로 마이크를 청한다", () => {
    const g = run(start().state, READY);
    const p = run(g.state, { type: "MAIN_BUTTON" });
    expect(p.state.phase).toBe("listening");
    expect(ofType(p.effects, "ACQUIRE_MIC")).toHaveLength(1);
  });

  it("마이크를 받으면 차례를 연다", () => {
    const p = run(afterGuide().state, { type: "MAIN_BUTTON" }, { type: "MIC_READY" });
    expect(p.state.micDeferred).toBe(false);
    expect(p.state.mic).toBe("on");
    expect(ofType(p.effects, "OPEN_TURN")).toHaveLength(1);
  });

  it("'다음' 방식이면 마이크를 받은 뒤 '다음' 안내를 먼저 읽고, 다 읽으면 차례를 연다", () => {
    const p = run(afterGuide({ manual: true }).state, { type: "MAIN_BUTTON" }, { type: "MIC_READY" });
    expect(ofType(p.effects, "SPEAK").map((f) => f.id)).toEqual(["manualGuide"]);
    expect(ofType(p.effects, "OPEN_TURN")).toHaveLength(0);
    const q = run(p.state, speakEnd(p.state));
    expect(ofType(q.effects, "OPEN_TURN")).toHaveLength(1);
  });

  it("마이크를 거절하면 글자 입력으로 바꾸고 이유를 읽은 뒤 입력 칸으로 초점을 옮긴다", () => {
    const p = run(afterGuide().state, { type: "MAIN_BUTTON" }, { type: "MIC_DENIED" });
    expect(p.state.inputMode).toBe("text");
    expect(ofType(p.effects, "SPEAK").map((f) => f.id)).toEqual(["micDenied"]);
    const q = run(p.state, speakEnd(p.state));
    expect(ofType(q.effects, "FOCUS").at(-1)).toEqual({ type: "FOCUS", target: "textInput" });
    expect(ofType(q.effects, "OPEN_TURN")).toHaveLength(0);
  });

  it("허용 창의 답이 늦으면 허용을 누르라고 소리로 알리고, 다 읽어도 차례를 열지 않는다", () => {
    const p = run(afterGuide().state, { type: "MAIN_BUTTON" }, { type: "TIMER", id: "micSay" });
    expect(ofType(p.effects, "SPEAK").map((f) => f.id)).toEqual(["micWaiting"]);
    const q = run(p.state, speakEnd(p.state));
    expect(ofType(q.effects, "OPEN_TURN")).toHaveLength(0);
  });
});

describe("확인 답 끝의 '다음'과 접수 뒤 이동 안내", () => {
  const SLOTS: LiveSlots = { product: "노트북", info: "가성비", options: "검은색", budget: "150만 원 이내" };

  function atConfirming(): Run {
    const s0 = createInitialLive({ cid: "c1", visit: "first", tts: true, speechAvailable: true });
    const a = run(s0, { type: "CONFIG", realtime: false }, { type: "START" });
    const b = run(a.state, speakEnd(a.state));
    const c = run(b.state, { type: "READY", engine: "fallback", inputMode: "voice" }, { type: "LISTEN_STARTED", late: false });
    const d = run(c.state, { type: "USER_TURN_END", text: "노트북 가성비 검은색 150만 원 이내", transcribed: true });
    const e = run(d.state, { type: "TURN_RESULT", reply: "", status: "confirming", slots: SLOTS });
    return run(e.state, speakEnd(e.state));
  }

  it("'네, 좋. 다음.'은 동의라서 요약을 다시 읽지 않고 바로 접수한다(실기기 기록 2026-11-30)", () => {
    const r = atConfirming();
    expect(r.state.phase).toBe("confirming");
    const p = run(r.state, { type: "USER_TURN_END", text: "네, 좋. 다음.", transcribed: true });
    expect(p.state.phase).toBe("registering");
    expect(ofType(p.effects, "REGISTER")).toHaveLength(1);
    expect(ofType(p.effects, "SPEAK").map((f) => f.id)).not.toContain("confirm");
  });

  it("'보내줘.'도 바로 접수한다", () => {
    const p = run(atConfirming().state, { type: "USER_TURN_END", text: "보내줘.", transcribed: true });
    expect(ofType(p.effects, "REGISTER")).toHaveLength(1);
  });

  it("접수되면 요청 목록으로 이동한다고 알리는 접수 안내를 읽는다", () => {
    const p = run(atConfirming().state, { type: "USER_TURN_END", text: "보내줘.", transcribed: true });
    const q = run(p.state, { type: "REGISTER_OK", requestId: "r1", queueNumber: 1, status: "queued" });
    expect(q.state.phase).toBe("done");
    expect(ofType(q.effects, "SPEAK")).toEqual([{ type: "SPEAK", id: "registered", text: script("registered", { n: 1 }) }]);
    expect(script("registered", { n: 1 })).toContain("요청 목록 화면으로 이동할게요");
  });
});
