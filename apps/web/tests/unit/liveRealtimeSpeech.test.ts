import { describe, expect, it, vi } from "vitest";
import { createRealtimeSpeech } from "@/lib/liveRealtimeSpeech";

describe("Realtime 안내 낭독", () => {
  it("안내를 이력과 도구 처리에서 분리하고 오디오 재생까지 끝나야 완료한다", () => {
    const send = vi.fn();
    const done = vi.fn();
    const speech = createRealtimeSpeech(send);
    speech.start("어떤 상품을 찾으세요?", false, done);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      type: "response.create",
      response: expect.objectContaining({ conversation: "none", tool_choice: "none" }),
    }));
    const response = { id: "resp_1", status: "completed", metadata: { lighthouse_script: "lh-script-1" } };
    expect(speech.receive({ type: "response.created", response })).toBe(true);
    expect(speech.receive({ type: "response.done", response })).toBe(true);
    expect(done).not.toHaveBeenCalled();
    expect(speech.receive({ type: "output_audio_buffer.stopped", response_id: response.id })).toBe(true);
    expect(done).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledWith(true);
    expect(speech.receive({ type: "output_audio_buffer.stopped", response_id: "normal-reply" })).toBe(false);
  });

  it("확인에 필요한 금액이 바뀌면 성공으로 처리하지 않는다", () => {
    const speech = createRealtimeSpeech(vi.fn());
    const done = vi.fn();
    speech.start("예산은 15만 원입니다.", true, done);
    const response = { id: "resp_1", status: "completed", metadata: { lighthouse_script: "lh-script-1" } };
    speech.receive({ type: "response.created", response });
    speech.receive({ type: "response.output_audio_transcript.done", response_id: response.id, transcript: "예산은 50만 원입니다." });
    speech.receive({ type: "output_audio_buffer.stopped", response_id: response.id });
    speech.receive({ type: "response.done", response });
    expect(done).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledWith(false);
  });

  it("취소된 안내의 늦은 이벤트가 일반 대화나 새 안내에 섞이지 않는다", () => {
    const send = vi.fn();
    const speech = createRealtimeSpeech(send);
    const oldDone = vi.fn();
    const newDone = vi.fn();
    speech.start("첫 안내", false, oldDone);
    speech.cancel();
    speech.start("새 안내", false, newDone);
    const response = { id: "resp_1", status: "cancelled", metadata: { lighthouse_script: "lh-script-1" } };
    expect(speech.receive({ type: "response.created", response })).toBe(true);
    expect(speech.receive({ type: "response.done", response })).toBe(true);
    expect(speech.receive({ type: "error", error: { event_id: "lh-script-1-cancel" } })).toBe(true);
    expect(oldDone).not.toHaveBeenCalled();
    expect(newDone).not.toHaveBeenCalled();
    speech.dispose();
  });
});
