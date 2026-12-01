import { NextResponse, type NextRequest } from "next/server";
import { isLiveEnabled, realCallTail, realtimeGate, spendRealCalls } from "@/lib/liveConfig";
import { requestPlan, type PlanMode } from "@/lib/livePlanner";
import { cleanSlot, SLOT_MAX } from "@/lib/liveText";
import { clientKey, createRateLimiter } from "@/lib/rateLimit";
import { readLimitedText } from "@/lib/readLimited";

// /live 필수 조건표 만들기. 실패해도 200과 plan:null을 돌려주고, 화면은 기본 조건표로 이어 간다.
// 로그에 제품과 이용자 말을 남기지 않는다.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 4_096;
const HEARD_MAX = 400;
const NO_STORE = { "Cache-Control": "no-store" };

// 통화 하나가 보통 두 번 부른다(처음, 덧붙일 질문). 메모리 방식이라 인스턴스마다 따로 센다.
const checkIpLimit = createRateLimiter({ limit: 20, windowMs: 10 * 60_000 });
const checkDailyLimit = createRateLimiter({ limit: 200, windowMs: 24 * 60 * 60_000 });

function failure(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status, headers: NO_STORE });
}

function noPlan(reason: "rate_limited" | "disabled" | "mock" | "no_key" | "daily_cap" | "budget" | "upstream") {
  return NextResponse.json({ plan: null, reason }, { headers: NO_STORE });
}

/** Origin 헤더가 있으면 요청 호스트와 같은 출처여야 한다(/api/live/call과 같은 검사). */
function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const hosts = [request.headers.get("x-forwarded-host"), request.headers.get("host"), request.nextUrl.host];
  return hosts.some((host) => host !== null && host.split(",")[0].trim() === originHost);
}

function readInput(text: string): { mode: PlanMode; product: string; heard: string } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const o = parsed as Record<string, unknown>;
  const product = cleanSlot(o.product, SLOT_MAX.product);
  if (!product) return null;
  return { mode: o.mode === "followup" ? "followup" : "initial", product, heard: cleanSlot(o.heard, HEARD_MAX) };
}

async function handlePlan(request: NextRequest, note: (text: string) => void) {
  if (!isLiveEnabled()) return failure(404, "disabled");
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return failure(415, "unsupported");
  }
  if (!isSameOrigin(request)) return failure(403, "forbidden");
  if (!checkIpLimit(clientKey(request.headers)).allowed) {
    note(" reason=rate_limited");
    return noPlan("rate_limited");
  }

  let text: string | null;
  try {
    text = await readLimitedText(request, MAX_BODY_BYTES);
  } catch {
    return failure(400, "invalid");
  }
  if (text === null) return failure(413, "too_large");
  const input = readInput(text);
  if (!input) return failure(400, "invalid");

  // 조건표는 Realtime 통화에서만 쓴다. Realtime을 못 쓰는 설정이면 유료 호출도 하지 않는다.
  const gate = realtimeGate();
  if (!gate.ok) {
    note(` reason=${gate.reason}`);
    return noPlan(gate.reason);
  }
  if (!checkDailyLimit("all").allowed) {
    note(" reason=daily_cap");
    return noPlan("daily_cap");
  }
  if (!spendRealCalls(1).ok) {
    note(` reason=budget${realCallTail()}`);
    return noPlan("budget");
  }

  try {
    const plan = await requestPlan(input, request.signal);
    note(` mode=${input.mode} ok${realCallTail()}`);
    return NextResponse.json({ plan }, { headers: NO_STORE });
  } catch (error) {
    const status = (error as { status?: unknown } | null)?.status;
    note(` mode=${input.mode} reason=upstream status=${typeof status === "number" ? status : "none"}${realCallTail()}`);
    return noPlan("upstream");
  }
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  let extra = "";
  const response = await handlePlan(request, (text) => {
    extra += text;
  });
  console.info(`POST /api/live/plan ${response.status} ${Date.now() - startedAt}ms${extra}`);
  return response;
}
