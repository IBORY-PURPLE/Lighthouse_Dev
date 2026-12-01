import { describe, expect, it } from "vitest";
import {
  checkEditedReview,
  checkReviewRow,
  composeReview,
  reviewInstructions,
  reviewRowsOf,
  ROW_BUDGET,
  ROW_NOT_FOUND,
  type ReviewSource,
} from "@/lib/researchReview";
import { buildResultFromSession } from "@/lib/researchResult";
import { RESULT_LIMITS } from "@/lib/resultInput";
import { formatReview, parseReview } from "@/lib/reviewFormat";
import type { ResearchView, SlotState } from "@/lib/researchSession";
import type { RequestDetailsView } from "@/lib/volunteerView";

// 봉사자 리뷰를 "이용자 요청 조건별 줄 + 맨 아래 문단"으로(2026-12-01 이용자 요청). DB는 그대로라 글 한 칸에 담는다.

const filled = (value: string): SlotState => ({ value, status: "filled", by: "volunteer" });

function makeView(review: ResearchView["review"] = {}): ResearchView {
  return {
    sessionId: "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d",
    volunteerId: "d-0000000000000001",
    purchase: "bought",
    slots: { model: filled("소니 WH-CH720N"), pros: filled("무게가 가벼워요"), photo: filled("1장") },
    extras: [],
    counters: { asked: {}, reasked: {} },
    pending: {},
    review,
    version: 5,
    lastSeq: 12,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    photos: [{ id: "p1", description: null, seenModel: null, shot: null, createdAt: "2026-12-01T00:00:00.000Z" }],
    messages: [],
  };
}

const NEEDS: RequestDetailsView = {
  summary: "제품은 헤드셋. 예산은 70만 원.",
  qa: [
    { q: "원하는 제품", a: "헤드셋" },
    { q: "알고 싶은 정보", a: "소음 차단 성능, 통화 품질" },
    { q: "주요 용도", a: "음악 감상" },
    { q: "착용 방식", a: "잘 모름" },
    { q: "원하는 브랜드", a: "Bose" },
    { q: "원하는 옵션", a: "검은색" },
    { q: "예산", a: "70만 원" },
  ],
};

const CONTEXT: ReviewSource["context"] = { product: "헤드셋", brand: "Bose", item: "헤드셋", condition: "정하지 않음", needs: NEEDS };
const KNOWN = ["헤드셋", "Bose", "소니 WH-CH720N", "무게가 가벼워요"];
const PARAGRAPH =
  "소니 WH-CH720N을 직접 구매해 쓴 봉사자의 리뷰예요. 사진으로 구매를 인증했고 무게가 가볍다고 느꼈어요. 최신 판매 정보는 쇼핑몰에서 직접 확인해 주세요.";

describe("리뷰 글 형식", () => {
  it("줄과 문단을 글 하나로 만들고 다시 나눈다", () => {
    const rows = [
      { label: "요청 상품", value: "소니 WH-CH720N" },
      { label: "주요 용도", value: "음악 감상에 쓰기 좋다고 했어요." },
    ];
    const text = formatReview(rows, PARAGRAPH);
    expect(text).toBe(`요청 상품: 소니 WH-CH720N\n주요 용도: 음악 감상에 쓰기 좋다고 했어요.\n\n${PARAGRAPH}`);
    expect(parseReview(text)).toEqual({ rows, paragraph: PARAGRAPH });
  });

  it("줄이 없으면 문단만이고, 옛 한 문단 리뷰는 그대로 문단이다", () => {
    expect(formatReview([], PARAGRAPH)).toBe(PARAGRAPH);
    expect(parseReview(PARAGRAPH)).toEqual({ rows: [], paragraph: PARAGRAPH });
  });

  it("줄 모양이 아닌 머리는 옛 글로 보고 통째로 문단이다", () => {
    const odd = "그냥 첫 줄이에요\n\n두 번째 문단이에요.";
    expect(parseReview(odd)).toEqual({ rows: [], paragraph: odd });
  });
});

describe("리뷰 줄 목록", () => {
  it("이용자 요청 카드와 같은 이름·순서로 만든다", () => {
    const rows = reviewRowsOf(CONTEXT);
    expect(rows.map((row) => row.label)).toEqual([
      "요청 상품",
      "예산",
      "상품 상태 조건",
      "알고 싶은 정보",
      "주요 용도",
      "착용 방식",
      "원하는 브랜드",
      "선호 조건",
    ]);
    expect(rows.map((row) => row.kind).slice(0, 3)).toEqual(["model", "price", "ask"]);
    expect(rows.find((row) => row.label === "원하는 브랜드")?.ask).toBe("Bose");
  });

  it("옛 질문 흐름의 상품·예산 질문은 앞 줄과 겹쳐 빼고 나머지 질문은 그대로 줄 이름이 된다", () => {
    const qa = [
      { q: "어떤 상품을 찾으세요?", a: "소니 무선 헤드셋" },
      { q: "어디에 쓰세요?", a: "출퇴근 지하철에서 써요" },
      { q: "예산은 얼마인가요?", a: "십만 원 정도" },
    ];
    const rows = reviewRowsOf({ ...CONTEXT, needs: { summary: "", qa } });
    expect(rows.map((row) => row.label)).toEqual(["요청 상품", "예산", "상품 상태 조건", "어디에 쓰세요?"]);
  });

  it("이용자 조건이 없으면 줄이 없다(옛 한 문단 리뷰)", () => {
    expect(reviewRowsOf({ ...CONTEXT, needs: null })).toEqual([]);
    expect(reviewRowsOf({ product: "헤드셋", brand: null, item: null })).toEqual([]);
  });

  it("긴 질문 문장·같은 이름은 줄로 만들지 않고 10줄을 넘기지 않는다", () => {
    const qa = [
      { q: "어떤 상황에서 주로 사용하실 예정인지 자세히 말씀해 주시겠어요?", a: "출퇴근" },
      { q: "주요 용도", a: "음악" },
      { q: "주요 용도", a: "통화" },
      ...Array.from({ length: 12 }, (_, index) => ({ q: `조건 ${index + 1}`, a: "예" })),
    ];
    const rows = reviewRowsOf({ ...CONTEXT, needs: { summary: "", qa } });
    const labels = rows.map((row) => row.label);
    expect(labels).not.toContain("어떤 상황에서 주로 사용하실 예정인지 자세히 말씀해 주시겠어요?");
    expect(labels.filter((label) => label === "주요 용도")).toHaveLength(1);
    expect(rows).toHaveLength(10);
  });
});

describe("줄 검사", () => {
  it("금액·재고·없는 기종·주소·전화번호·여러 줄을 막는다", () => {
    expect(checkReviewRow("예산 70만 원 안에 들어요.", KNOWN, "edit").join()).toContain("가격");
    expect(checkReviewRow("Bose QC45와 비교했어요.", KNOWN, "edit").join()).toContain("자료에 없는 기종");
    expect(checkReviewRow("www.example.com에서 봤어요.", KNOWN, "edit").join()).toContain("주소");
    expect(checkReviewRow("010-1234-5678로 물어봤어요.", KNOWN, "edit").join()).toContain("전화번호");
    expect(checkReviewRow("첫 줄\n둘째 줄", KNOWN, "edit").join()).toContain("한 줄");
    expect(checkReviewRow("가".repeat(101), KNOWN, "edit").join()).toContain("100자");
    expect(checkReviewRow("가".repeat(81), KNOWN, "ai").join()).toContain("80자");
  });

  it("평범한 확인 문장과 고정 문장은 통과한다", () => {
    expect(checkReviewRow("소니 WH-CH720N은 가벼워서 오래 쓰기 편하다고 했어요.", KNOWN, "ai")).toEqual([]);
    expect(checkReviewRow(ROW_NOT_FOUND, KNOWN, "ai")).toEqual([]);
    expect(checkReviewRow(ROW_BUDGET, KNOWN, "edit")).toEqual([]);
  });

  it("예산 줄은 봉사자가 확인한 가격을 쓸 수 있고, 재고·주소·전화번호는 그래도 막는다", () => {
    expect(checkReviewRow("32만 9천 원이에요. 예산 안이에요.", KNOWN, "edit", { price: true })).toEqual([]);
    expect(checkReviewRow("할인가 329,000원으로 확인했어요.", KNOWN, "edit", { price: true })).toEqual([]);
    expect(checkReviewRow("32만 원인데 품절이에요.", KNOWN, "edit", { price: true }).join()).toContain("재고");
    expect(checkReviewRow("32만 원, www.example.com", KNOWN, "edit", { price: true }).join()).toContain("주소");
    expect(checkReviewRow("32만 원, 010-1234-5678", KNOWN, "edit", { price: true }).join()).toContain("전화번호");
    // 예산이 아닌 줄은 그대로 가격을 막고, 예산 줄에 적으라고 알려 준다.
    expect(checkReviewRow("32만 원이에요.", KNOWN, "edit").join()).toContain("'예산' 줄");
  });
});

describe("초안 만들기", () => {
  it("기종·예산은 서버 값, AI 줄은 검사를 통과한 것만, 나머지는 확인하지 못했어요", () => {
    const rows = reviewRowsOf(CONTEXT);
    const ids = Object.fromEntries(rows.map((row) => [row.label, row.id]));
    const text = composeReview(
      rows,
      makeView(),
      PARAGRAPH,
      {
        [ids["원하는 브랜드"]]: "봉사자가 고른 제품은 소니예요. Bose 제품은 비교하지 않았어요.",
        [ids["알고 싶은 정보"]]: "할인해서 19,900원에 샀어요.",
        [ids["예산"]]: "70만 원이면 충분해요.",
      },
      KNOWN,
    );
    const parts = parseReview(text);
    const value = (label: string) => parts.rows.find((row) => row.label === label)?.value;
    expect(value("요청 상품")).toBe("소니 WH-CH720N");
    expect(value("예산")).toBe(ROW_BUDGET);
    expect(value("원하는 브랜드")).toBe("봉사자가 고른 제품은 소니예요. Bose 제품은 비교하지 않았어요.");
    expect(value("알고 싶은 정보")).toBe(ROW_NOT_FOUND);
    expect(value("주요 용도")).toBe(ROW_NOT_FOUND);
    expect(parts.paragraph).toBe(PARAGRAPH);
  });

  it("줄이 있을 때만 줄 지시가 붙는다", () => {
    expect(reviewInstructions()).not.toContain('"rows"');
    expect(reviewInstructions(true)).toContain('"rows"');
    expect(reviewInstructions(true)).toContain(ROW_NOT_FOUND);
  });
});

describe("봉사자가 고친 리뷰 검사", () => {
  const rows = reviewRowsOf(CONTEXT);
  const draft = composeReview(rows, makeView(), PARAGRAPH, {}, KNOWN);

  it("예산 줄에 봉사자가 확인한 가격을 쓰면 그대로 저장한다", () => {
    const parts = parseReview(draft);
    const edited = formatReview(
      parts.rows.map((row) =>
        row.label === "예산"
          ? { ...row, value: "32만 9천 원이에요. 예산 안이에요." }
          : row.label === "주요 용도"
            ? { ...row, value: "음악 듣기에 좋다고 했어요." }
            : row,
      ),
      PARAGRAPH,
    );
    const checked = checkEditedReview(edited, rows, KNOWN);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const saved = parseReview(checked.text);
    expect(saved.rows.find((row) => row.label === "예산")?.value).toBe("32만 9천 원이에요. 예산 안이에요.");
    expect(saved.rows.find((row) => row.label === "주요 용도")?.value).toBe("음악 듣기에 좋다고 했어요.");
  });

  it("예산 줄에 재고를 쓰거나 문단에 가격을 쓰면 막는다", () => {
    const parts = parseReview(draft);
    const stock = formatReview(
      parts.rows.map((row) => (row.label === "예산" ? { ...row, value: "32만 원인데 재고가 없어요." } : row)),
      PARAGRAPH,
    );
    const stockChecked = checkEditedReview(stock, rows, KNOWN);
    expect(stockChecked.ok).toBe(false);
    if (!stockChecked.ok) expect(stockChecked.reasons.join()).toContain("예산: 재고");
    const priced = checkEditedReview(formatReview(parts.rows, `${PARAGRAPH} 가격은 32만 원이에요.`), rows, KNOWN);
    expect(priced.ok).toBe(false);
    if (!priced.ok) expect(priced.reasons.join()).toContain("가격은 '예산' 줄에 적어 주세요.");
  });

  it("줄 이름·개수를 바꾸면 막는다", () => {
    const parts = parseReview(draft);
    const renamed = formatReview(
      parts.rows.map((row, index) => (index === 3 ? { ...row, label: "가격" } : row)),
      PARAGRAPH,
    );
    expect(checkEditedReview(renamed, rows, KNOWN)).toMatchObject({ ok: false });
    expect(checkEditedReview(formatReview(parts.rows.slice(1), PARAGRAPH), rows, KNOWN)).toMatchObject({ ok: false });
    expect(checkEditedReview(PARAGRAPH, rows, KNOWN)).toMatchObject({ ok: false });
  });

  it("줄에 금액을 쓰면 그 줄 이름을 붙여 이유를 돌려준다", () => {
    const parts = parseReview(draft);
    const edited = formatReview(
      parts.rows.map((row) => (row.label === "알고 싶은 정보" ? { ...row, value: "지금 19,900원이에요." } : row)),
      PARAGRAPH,
    );
    const checked = checkEditedReview(edited, rows, KNOWN);
    expect(checked.ok).toBe(false);
    if (checked.ok) return;
    expect(checked.reasons.some((reason) => reason.startsWith("알고 싶은 정보: "))).toBe(true);
  });

  it("줄이 없으면 옛 문단 검사 그대로다", () => {
    expect(checkEditedReview(PARAGRAPH, [], KNOWN)).toEqual({ ok: true, text: PARAGRAPH });
    expect(checkEditedReview("짧아요.", [], KNOWN)).toMatchObject({ ok: false });
  });
});

describe("보내기", () => {
  it("검수된 줄 구조를 그대로 보낸다", () => {
    const rows = reviewRowsOf(CONTEXT);
    const text = composeReview(rows, makeView(), PARAGRAPH, {}, KNOWN);
    const [first] = buildResultFromSession(makeView({ status: "confirmed", text, rev: 2 }));
    expect(first.guide).toBe(text);
    expect(parseReview(first.guide).rows).toHaveLength(rows.length);
    expect([...first.guide].length).toBeLessThanOrEqual(RESULT_LIMITS.guideMax);
  });

  it("옛 한 문단 리뷰는 한 줄로 합쳐 보낸다", () => {
    const [first] = buildResultFromSession(makeView({ status: "confirmed", text: `${PARAGRAPH}\n덧붙임`, rev: 2 }));
    expect(first.guide).toBe(`${PARAGRAPH} 덧붙임`);
  });
});
