// POST /api/live/plan과 글 모델 요청 모양. OpenAI는 가짜다(유료 호출 없음).
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create } };
  },
  APIError: class extends Error {},
}));

const PLAN = { digital: true, conditions: [] };

function planRequest(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost/api/live/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

let route: typeof import("@/app/api/live/plan/route");

beforeEach(async () => {
  vi.resetModules();
  create.mockReset();
  create.mockResolvedValue({ choices: [{ message: { content: JSON.stringify(PLAN) } }] });
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("LIVE_ENABLED", "on");
  vi.stubEnv("LIVE_REALTIME", "on");
  vi.stubEnv("LLM_MODE", "live");
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.stubEnv("LIVE_REAL_CALL_BUDGET", "");
  vi.stubEnv("LIVE_PLAN_REASONING", "");
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  route = await import("@/app/api/live/plan/route");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/live/plan", () => {
  it("gpt-6-luna를 추론 없이, 정한 JSON 모양으로, 저장하지 않게 부른다", async () => {
    const res = await route.POST(planRequest({ mode: "initial", product: "노트북", heard: "인강용" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ plan: PLAN });
    const sent = create.mock.calls[0][0];
    expect(sent.model).toBe("gpt-6-luna");
    expect(sent.reasoning_effort).toBe("none");
    expect(sent.store).toBe(false);
    expect(sent.response_format.json_schema.strict).toBe(true);
    expect(JSON.parse(sent.messages[1].content)).toEqual({ mode: "initial", product: "노트북", heard: "인강용" });
    expect(sent.messages[0].content).toContain("화면 읽기 프로그램, 장애, 시력, 보조 기기 사용 여부");
  });

  it("LIVE_PLAN_REASONING=low면 추론을 켠다", async () => {
    vi.stubEnv("LIVE_PLAN_REASONING", "low");
    await route.POST(planRequest({ product: "노트북" }));
    expect(create.mock.calls[0][0].reasoning_effort).toBe("low");
  });

  it("보내는 글의 전화번호는 가리고, 로그에 이용자 글을 남기지 않는다", async () => {
    await route.POST(planRequest({ product: "노트북", heard: "010-1234-5678 로 알려 줘" }));
    expect(create.mock.calls[0][0].messages[1].content).not.toContain("1234");
    const logged = vi.mocked(console.info).mock.calls.flat().join(" ");
    expect(logged).not.toContain("노트북");
  });

  it("모델 호출이 실패하거나 답이 JSON이 아니면 plan null이다", async () => {
    create.mockRejectedValueOnce(new Error("boom"));
    expect(await (await route.POST(planRequest({ product: "노트북" }))).json()).toEqual({ plan: null, reason: "upstream" });
    create.mockResolvedValueOnce({ choices: [{ message: { content: "아니요" } }] });
    expect(await (await route.POST(planRequest({ product: "노트북" }))).json()).toEqual({ plan: null, reason: "upstream" });
  });

  it("Realtime이 꺼져 있으면 유료 호출을 하지 않는다", async () => {
    vi.stubEnv("LIVE_REALTIME", "off");
    expect(await (await route.POST(planRequest({ product: "노트북" }))).json()).toEqual({ plan: null, reason: "disabled" });
    expect(create).not.toHaveBeenCalled();
  });

  it("로컬 실호출 예산이 다 찼으면 부르지 않는다", async () => {
    vi.stubEnv("LIVE_REAL_CALL_BUDGET", "0");
    expect(await (await route.POST(planRequest({ product: "노트북" }))).json()).toEqual({ plan: null, reason: "budget" });
    expect(create).not.toHaveBeenCalled();
  });

  it("다른 출처, JSON이 아닌 본문, 빈 제품, 큰 본문, 꺼진 /live는 거절한다", async () => {
    expect((await route.POST(planRequest({ product: "노트북" }, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await route.POST(planRequest("x", { "Content-Type": "text/plain" }))).status).toBe(415);
    expect((await route.POST(planRequest("{"))).status).toBe(400);
    expect((await route.POST(planRequest({ product: " " }))).status).toBe(400);
    expect((await route.POST(planRequest({ product: "노트북", heard: "가".repeat(5_000) }))).status).toBe(413);
    vi.stubEnv("LIVE_ENABLED", "off");
    expect((await route.POST(planRequest({ product: "노트북" }))).status).toBe(404);
    expect(create).not.toHaveBeenCalled();
  });

  it("주소 하나가 10분에 20번을 넘기면 부르지 않는다", async () => {
    for (let i = 0; i < 20; i++) await route.POST(planRequest({ product: "노트북" }));
    expect(await (await route.POST(planRequest({ product: "노트북" }))).json()).toEqual({ plan: null, reason: "rate_limited" });
    expect(create).toHaveBeenCalledTimes(20);
  });
});
