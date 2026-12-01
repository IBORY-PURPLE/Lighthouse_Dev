// /live 필수 조건표: 거르기와 상한(liveConditions), Realtime 도구 흐름(liveRealtimeEvents), 확인 요약·접수 본문.
// 글 모델 답은 가짜 값이다. 실제 gpt-6-luna의 조건 품질은 이 시험이 보지 않는다.
import { describe, expect, it } from "vitest";
import {
  addFollowup, applyAnswers, boardBudget, boardOutput, conditionAnswers, createBoard, needsFollowup, nextCondition,
  type ConditionBoard, type PlanSeed,
} from "@/lib/liveConditions";
import type { EngineEvent, LiveSlots } from "@/lib/liveEngine";
import {
  createRealtimeTracker, PLAN_MAX_PER_CALL, realtimeOp, realtimeStep,
  type RealtimeAction, type RealtimeTracker,
} from "@/lib/liveRealtimeEvents";
import { toLiveRequest } from "@/lib/liveRequest";
import { groundSlots, toDraft } from "@/lib/liveText";

const SEED: PlanSeed = { product: "노트북", heard: "", budget: "", brand: "" };
const cond = (id: string, label: string, question: string, answer = "") => ({ id, label, question, why: "필요해요", answer });
const USAGE = cond("usage", "주된 용도", "주로 어떤 일에 쓰실 거예요?");
const CARRY = cond("carry", "들고 다니기", "자주 들고 다니세요?");
const SCREEN = cond("screen_reader", "화면 읽기", "어떤 화면 읽기 프로그램을 쓰세요?");
const LAPTOP = { digital: true, conditions: [USAGE, SCREEN, CARRY] };

const ids = (b: ConditionBoard) => b.items.map((x) => x.id);

describe("createBoard", () => {
  it("화면 읽기 프로그램 질문은 버리고, 디지털 기기는 브랜드와 예산을 넣어 4개를 넘지 않는다", () => {
    const board = createBoard({ digital: true, conditions: [USAGE, SCREEN, CARRY, cond("screen", "화면 크기", "큰 화면이 필요하세요?")] }, SEED);
    expect(ids(board)).toEqual(["usage", "carry", "brand", "budget"]);
    expect(board.items[2].question).toBe("원하시는 브랜드가 있으세요?");
    expect(JSON.stringify(board)).not.toContain("화면 읽기");
  });

  it.each(["센스리더를 쓰세요?", "스크린 리더를 쓰세요?", "VoiceOver를 쓰세요?", "NVDA를 쓰세요?", "시력은 어느 정도세요?", "장애 정도를 알려 주세요", "전화번호가 어떻게 되세요?"])(
    "묻지 않기로 한 질문은 버린다: %s",
    (question) => {
      const board = createBoard({ digital: false, conditions: [cond("x", "확인", question), USAGE] }, SEED);
      expect(ids(board)).toEqual(["usage", "budget"]);
    },
  );

  it("브랜드 문구는 모델이 달리 적어도 정해진 질문을 쓴다", () => {
    const board = createBoard({ digital: true, conditions: [cond("brand", "회사", "LG와 삼성 중 어디가 좋으세요?")] }, SEED);
    expect(board.items.find((x) => x.id === "brand")?.question).toBe("원하시는 브랜드가 있으세요?");
  });

  it("전자 기기가 아니고 모델이 브랜드를 넣지 않았으면 브랜드를 묻지 않는다", () => {
    expect(ids(createBoard({ digital: false, conditions: [USAGE] }, SEED))).toEqual(["usage", "budget"]);
  });

  it("이미 말한 브랜드와 예산은 답한 것으로 두어 묻지 않는다", () => {
    const board = createBoard(LAPTOP, { ...SEED, brand: "삼성", budget: "100만 원" });
    expect(conditionAnswers(board)).toEqual([{ label: "원하는 브랜드", answer: "삼성" }]);
    expect(boardBudget(board)).toBe("100만 원");
    expect(nextCondition(board)?.id).toBe("usage");
  });

  it("글 모델 답이 없으면 기본 조건(용도, 꼭 필요한 점, 브랜드, 예산)이고 덧붙이는 질문은 없다", () => {
    for (const raw of [null, {}, { conditions: "x" }, { digital: true, conditions: [] }]) {
      const board = createBoard(raw, SEED);
      expect(ids(board)).toEqual(["usage", "must", "brand", "budget"]);
      expect(board.followupDone).toBe(true);
    }
  });
});

describe("applyAnswers", () => {
  const board = createBoard(LAPTOP, SEED);

  it("한 번에 여러 답을 적고 남은 것 하나를 다음 질문으로 준다", () => {
    const next = applyAnswers(board, {
      answers: [
        { id: "usage", status: "answered", value: "문서 작업" },
        { id: "budget", status: "answered", value: "100만 원" },
        { id: "carry", status: "unknown", value: "버려질 글" },
        { id: "nothing", status: "answered", value: "x" },
      ],
      stop: false,
    });
    expect(boardOutput(next)).toMatchObject({ ok: true, next: { id: "brand" }, remaining: 1 });
    expect(conditionAnswers(next)).toEqual([
      { label: "주된 용도", answer: "문서 작업" },
      { label: "들고 다니기", answer: "잘 모름" },
    ]);
  });

  it("질문을 그만하라고 하면 묻지 않은 것은 보내지 않고 덧붙이지도 않는다", () => {
    const next = applyAnswers(board, { answers: [{ id: "usage", status: "answered", value: "문서" }], stop: true });
    expect(boardOutput(next)).toEqual({ ok: true, done: true });
    expect(needsFollowup(next)).toBe(false);
    expect(conditionAnswers(next)).toEqual([{ label: "주된 용도", answer: "문서" }]);
  });

  it("덧붙이는 조건은 하나만이고, 겹치거나 묻지 않기로 한 것은 넣지 않는다", () => {
    const filled = applyAnswers(board, { answers: ids(board).map((id) => ({ id, status: "answered", value: "값" })), stop: false });
    expect(needsFollowup(filled)).toBe(true);
    const added = addFollowup(filled, {
      conditions: [USAGE, SCREEN, cond("tool", "편집 프로그램", "어떤 편집 프로그램을 쓰세요?"), cond("more", "저장 공간", "파일이 많으세요?")],
    });
    expect(added.items.length).toBe(filled.items.length + 1);
    expect(nextCondition(added)?.id).toBe("tool");
    expect(needsFollowup(added)).toBe(false);
  });
});

// ---------- Realtime 도구 흐름 ----------

const fc = (name: string, callId: string, args: unknown) => ({ type: "function_call", name, call_id: callId, arguments: JSON.stringify(args) });
const done = (...output: unknown[]) => ({ type: "response.done", response: { status: "completed", output } });
const emits = (a: RealtimeAction[]): EngineEvent[] => a.flatMap((x) => ("emit" in x ? [x.emit] : []));
const plans = (a: RealtimeAction[]) => a.flatMap((x) => ("plan" in x ? [x.plan] : []));
type Sent = { type: string; item?: { type: string; call_id: string; output: string } };
const sends = (a: RealtimeAction[]) => a.flatMap((x) => ("send" in x ? [x.send as Sent] : []));
const outputs = (a: RealtimeAction[]) => sends(a).flatMap((s) => (s.item?.type === "function_call_output" ? [JSON.parse(s.item.output) as Record<string, unknown>] : []));
const creates = (a: RealtimeAction[]) => sends(a).filter((s) => s.type === "response.create").length;

const PLAN_ARGS = { product: "노트북", heard: "", brand: "", budget: "" };
const answers = (list: [string, string][], stop = false) => ({ answers: list.map(([id, value]) => ({ id, status: "answered", value })), stop });

function started(raw: unknown = LAPTOP): RealtimeTracker {
  const a = realtimeStep(createRealtimeTracker(30), done(fc("plan_conditions", "p1", PLAN_ARGS)));
  return realtimeOp(a.tracker, { op: "planned", callId: "p1", raw }).tracker;
}
const confirm = (t: RealtimeTracker, slots: Partial<LiveSlots> = {}) =>
  realtimeStep(t, done(fc("confirm_request", "c1", { product: "노트북", info: "", options: "", budget: "", ...slots })));

describe("Realtime 조건표 흐름", () => {
  it("plan_conditions는 조건표를 요청하고, 상태 기계에는 아무것도 알리지 않는다", () => {
    const r = realtimeStep(createRealtimeTracker(30), done(fc("plan_conditions", "p1", { ...PLAN_ARGS, heard: "인강용", budget: "90만 원" })));
    expect(plans(r.actions)).toEqual([{ callId: "p1", mode: "initial", product: "노트북", heard: "인강용, 예산: 90만 원" }]);
    expect(emits(r.actions)).toEqual([]);
    expect(creates(r.actions)).toBe(0);
  });

  it("조건표가 오면 다음 질문 하나를 도구 결과로 넣고 말을 시킨다", () => {
    const a = realtimeStep(createRealtimeTracker(30), done(fc("plan_conditions", "p1", PLAN_ARGS)));
    const r = realtimeOp(a.tracker, { op: "planned", callId: "p1", raw: LAPTOP });
    expect(outputs(r.actions)).toEqual([expect.objectContaining({ ok: true, next: expect.objectContaining({ id: "usage" }) })]);
    expect(creates(r.actions)).toBe(1);
    expect(r.tracker.pendingPlan).toBeNull();
  });

  it("같은 조건표 응답이 두 번 오거나 모르는 호출이면 아무것도 하지 않는다", () => {
    expect(realtimeOp(started(), { op: "planned", callId: "p1", raw: LAPTOP }).actions).toEqual([]);
  });

  it.each(["listen", "cancelResponse", "respond"] as const)("기다리는 동안 %s가 오면 결과만 넣고 말은 시키지 않는다", (kind) => {
    const a = realtimeStep(createRealtimeTracker(30), done(fc("plan_conditions", "p1", PLAN_ARGS)));
    const op = kind === "listen" ? { op: kind, keep: false } : kind === "respond" ? { op: kind, text: "", source: "voice" as const } : { op: kind };
    const b = realtimeOp(a.tracker, op);
    const r = realtimeOp(b.tracker, { op: "planned", callId: "p1", raw: LAPTOP });
    expect(outputs(r.actions)).toHaveLength(1);
    expect(creates(r.actions)).toBe(0);
    expect(r.tracker.board).not.toBeNull();
  });

  it("말과 함께 불러도 그 소리가 끝났다고 차례를 열지 않는다", () => {
    let t = realtimeStep(createRealtimeTracker(30), { type: "response.created" }).tracker;
    t = realtimeStep(t, { type: "output_audio_buffer.started" }).tracker;
    const a = realtimeStep(t, done(fc("plan_conditions", "p1", PLAN_ARGS)));
    const b = realtimeStep(a.tracker, { type: "output_audio_buffer.stopped" });
    expect(emits([...a.actions, ...b.actions])).toEqual([]);
  });

  it("record_answers는 바로 다음 질문을 돌려주고, 다 차면 덧붙일 질문을 한 번 알아본 뒤 done이다", () => {
    const one = realtimeStep(started(), done(fc("record_answers", "r1", answers([["usage", "영상 편집"]]))));
    expect(outputs(one.actions)[0]).toMatchObject({ next: { id: "carry" } });
    expect(creates(one.actions)).toBe(1);

    const all = realtimeStep(one.tracker, done(fc("record_answers", "r2", answers([["carry", "자주"], ["brand", "LG"], ["budget", "150만 원"]]))));
    expect(plans(all.actions)).toEqual([expect.objectContaining({ callId: "r2", mode: "followup", heard: expect.stringContaining("영상 편집") })]);
    expect(creates(all.actions)).toBe(0);

    const extra = realtimeOp(all.tracker, { op: "planned", callId: "r2", raw: { conditions: [cond("tool", "편집 프로그램", "어떤 편집 프로그램을 쓰세요?")] } });
    expect(outputs(extra.actions)[0]).toMatchObject({ next: { id: "tool" } });

    const last = realtimeStep(extra.tracker, done(fc("record_answers", "r3", answers([["tool", "프리미어"]]))));
    expect(plans(last.actions)).toEqual([]);
    expect(outputs(last.actions)[0]).toEqual({ ok: true, done: true });
  });

  it("맞장구 소리에 이어 재생되는 다음 질문은 재생이 끝날 때 REPLY_END를 낸다(소리 도중 신호음·마이크 금지)", () => {
    const feed = (t: RealtimeTracker, events: unknown[]) => {
      let cur = t;
      const out: EngineEvent[] = [];
      for (const e of events) {
        const r = realtimeStep(cur, e);
        cur = r.tracker;
        out.push(...emits(r.actions));
      }
      return { tracker: cur, out };
    };
    // 맞장구를 말하면서 record_answers를 부르고, 앱이 곧바로 다음 질문을 시킨다. 소리는 끊김 없이 이어져 started가 다시 오지 않는다.
    const speaking = feed(started(), [
      { type: "response.created" },
      { type: "output_audio_buffer.started" },
      done(fc("record_answers", "r1", answers([["usage", "문서"]]))),
      { type: "response.created" },
      { type: "response.output_audio_transcript.done", transcript: "자주 들고 다니실 건가요?" },
      done(),
    ]);
    expect(speaking.out.filter((e) => e.type === "REPLY_END")).toEqual([]);
    const drained = feed(speaking.tracker, [{ type: "output_audio_buffer.stopped" }, { type: "output_audio_buffer.cleared" }]);
    expect(drained.out).toEqual([{ type: "REPLY_END" }]);
    expect(drained.tracker).toMatchObject({ bufferBusy: false, endOnDrain: false });

    // 재생이 이미 멎은 뒤에 끝난 소리 없는 응답은 예전처럼 바로 REPLY_END다.
    const quiet = feed(drained.tracker, [{ type: "response.created" }, done()]);
    expect(quiet.out).toEqual([{ type: "REPLY_END" }]);
  });

  it("덧붙일 질문을 못 받아도 done으로 이어 간다", () => {
    const all = realtimeStep(started(), done(fc("record_answers", "r1", answers([["usage", "문서"], ["carry", "가끔"], ["brand", "LG"], ["budget", "90만 원"]]))));
    const r = realtimeOp(all.tracker, { op: "planned", callId: "r1", raw: null });
    expect(outputs(r.actions)[0]).toEqual({ ok: true, done: true });
    expect(creates(r.actions)).toBe(1);
  });

  it("confirm_request에는 앱의 조건표 답을 붙이고, 모델이 비운 예산은 조건표에서 채운다", () => {
    const t = realtimeStep(started(), done(fc("record_answers", "r1", answers([["usage", "문서"], ["budget", "90만 원"]])))).tracker;
    expect(emits(confirm(t).actions)[0]).toEqual(
      { type: "INTENT", kind: "confirm", callId: "c1", slots: expect.objectContaining({ budget: "90만 원", conditions: [{ label: "주된 용도", answer: "문서" }] }) },
    );
  });

  it("확인한 뒤 조건이 바뀌면 바로 등록하지 않고 다시 확인시킨다", () => {
    let t = confirm(started()).tracker;
    const same = realtimeStep(t, done(fc("register_request", "g1", {})));
    expect(emits(same.actions)).toContainEqual({ type: "INTENT", kind: "register", callId: "g1" });

    const changed = realtimeStep(t, done(fc("record_answers", "r1", answers([["brand", "LG"]]))));
    t = changed.tracker;
    const blocked = realtimeStep(t, done(fc("register_request", "g2", {})));
    expect(emits(blocked.actions)).toEqual([]);
    expect(outputs(blocked.actions)[0]).toEqual({ ok: false, error: "need_confirm" });
    const after = confirm(blocked.tracker).tracker;
    expect(emits(realtimeStep(after, done(fc("register_request", "g3", {}))).actions)).toContainEqual({ type: "INTENT", kind: "register", callId: "g3" });
  });

  it("확인한 뒤의 record_answers가 아무것도 바꾸지 않았으면 등록을 막지 않는다", () => {
    const filled = realtimeStep(started(), done(fc("record_answers", "r1", answers([["usage", "문서"]])))).tracker;
    const t = confirm(filled).tracker;
    const noop = realtimeStep(t, done(fc("record_answers", "r2", answers([["usage", "문서"]])))).tracker;
    expect(emits(realtimeStep(noop, done(fc("register_request", "g1", {}))).actions)).toContainEqual({ type: "INTENT", kind: "register", callId: "g1" });
  });

  it("record_answers와 confirm_request가 한 응답에 오면 조건을 먼저 적고 말은 시키지 않는다", () => {
    const r = realtimeStep(started(), done(
      fc("record_answers", "r1", answers([["usage", "문서"]])),
      fc("confirm_request", "c1", { product: "노트북", info: "", options: "", budget: "" }),
    ));
    expect(creates(r.actions)).toBe(0);
    expect(plans(r.actions)).toEqual([]);
    expect(emits(r.actions)[0]).toMatchObject({ kind: "confirm", slots: { conditions: [{ label: "주된 용도", answer: "문서" }] } });
  });

  it("조건표 없이 record_answers가 오면 no_plan을 돌려준다", () => {
    const r = realtimeStep(createRealtimeTracker(30), done(fc("record_answers", "r1", answers([]))));
    expect(outputs(r.actions)[0]).toEqual({ ok: false, error: "no_plan" });
  });

  it(`조건표는 한 통화에서 ${PLAN_MAX_PER_CALL}번까지만 새로 만든다`, () => {
    const t = { ...started(), planCount: PLAN_MAX_PER_CALL };
    const r = realtimeStep(t, done(fc("plan_conditions", "p9", { ...PLAN_ARGS, product: "밥솥" })));
    expect(plans(r.actions)).toEqual([]);
    expect(creates(r.actions)).toBe(1);
  });
});

describe("확인 요약과 접수 본문", () => {
  const slots: LiveSlots = {
    product: "노트북", info: "소음", options: "", budget: "90만 원",
    conditions: [{ label: "주된 용도", answer: "문서 작업" }, { label: "원하는 브랜드", answer: "잘 모름" }],
  };

  it("근거 검사와 정리를 거쳐도 조건이 남고, 읽어 주는 요약에 들어간다", () => {
    const draft = toDraft(groundSlots(slots, ["노트북 사고 싶어요 문서 작업"]))!;
    expect(draft.conditions).toEqual(slots.conditions);
    expect(draft.summary).toBe("제품은 노트북. 알고 싶은 정보는 소음. 조건은 주된 용도 문서 작업, 원하는 브랜드 잘 모름. 예산은 90만 원.");
  });

  it("조건마다 질문·답 하나씩 봉사자에게 간다", () => {
    const body = toLiveRequest(toDraft(slots)!, "cid-1")!;
    expect(body.details.qa.map((x) => x.q)).toEqual(["원하는 제품", "알고 싶은 정보", "주된 용도", "원하는 브랜드", "예산"]);
    expect(body.budget).toBe("90만 원");
  });

  it("브랜드가 '상관없어요'여도 새 제품·중고 상태를 상관없음으로 바꾸지 않는다", () => {
    const body = toLiveRequest(toDraft({ ...slots, conditions: [{ label: "원하는 브랜드", answer: "상관없어요" }] })!, "cid-2")!;
    expect(body.condition).toBe("정하지 않음");
  });

  it("조건 답에서 중고를 말했으면 상태에 반영한다", () => {
    const body = toLiveRequest(toDraft({ ...slots, conditions: [{ label: "새것 여부", answer: "중고도 좋아요" }] })!, "cid-3")!;
    expect(body.condition).toBe("중고");
  });
});
