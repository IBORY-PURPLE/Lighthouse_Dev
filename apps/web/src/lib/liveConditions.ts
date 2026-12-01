// /live 필수 조건표: 글 모델이 만든 조건을 거르고, 다음 질문을 고르고, 답을 적는다.
// 순수 함수만 둔다(연결, 타이머, DOM 없음). 질문 개수·브랜드 질문·묻지 않을 것은 모델에 맡기지 않고 여기서 지킨다.
import type { LiveConditionAnswer } from "@/lib/liveEngine";
import { cleanSlot, SLOT_MAX } from "@/lib/liveText";

/** 처음 만드는 조건표의 상한(브랜드·예산 포함). */
export const CONDITION_MAX_INITIAL = 4;
/** 답을 다 들은 뒤 더하는 조건의 상한. */
export const CONDITION_MAX_FOLLOWUP = 1;
export const CONDITION_LABEL_MAX = 20;
export const CONDITION_QUESTION_MAX = 60;
export const CONDITION_WHY_MAX = 80;
export const CONDITION_ANSWER_MAX = 60;
export const UNKNOWN_ANSWER = "잘 모름";

export const BRAND_ID = "brand";
export const BUDGET_ID = "budget";
const BRAND_BASE = { id: BRAND_ID, label: "원하는 브랜드", question: "원하시는 브랜드가 있으세요?", why: "브랜드에 따라 찾는 제품이 달라져요" };
const BUDGET_BASE = { id: BUDGET_ID, label: "예산", question: "예산은 어느 정도로 생각하세요?", why: "예산 안에서 찾으려고요" };

/** skipped: 이용자가 질문을 그만하라고 해서 묻지 않은 것(봉사자에게 보내지 않는다). unknown: 물었는데 모르거나 상관없다고 한 것. */
export type ConditionStatus = "open" | "answered" | "unknown" | "skipped";

export interface ConditionItem {
  id: string;
  label: string;
  question: string;
  why: string;
  status: ConditionStatus;
  answer: string;
}

export interface ConditionBoard {
  product: string;
  items: ConditionItem[];
  followupDone: boolean;
}

/** 이용자가 조건표를 만들기 전에 이미 말한 것. */
export interface PlanSeed { product: string; heard: string; budget: string; brand: string }

// 2026-11-30 이용자 결정: 화면 읽기 프로그램은 묻지 않고 브랜드를 묻는다. 장애·시력과 연락처도 묻지 않는다.
const BANNED = /화면\s*(?:을\s*)?(?:읽|낭독)|스크린\s*리더|센스\s*리더|보이스\s*오버|voice\s*over|screen\s*reader|nvda|장애|시력|전화\s*번호|성함|결제\s*정보|카드\s*번호|(?:집|배송)\s*주소/i;
const ID_PATTERN = /^[a-z][a-z0-9_]{0,23}$/;

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** 모델이 준 조건 하나를 거른다. 이름이나 질문이 비었거나 묻지 않기로 한 내용이면 null. */
function readItem(value: unknown, index: number): ConditionItem | null {
  const o = record(value);
  const label = cleanSlot(o.label, CONDITION_LABEL_MAX);
  const question = cleanSlot(o.question, CONDITION_QUESTION_MAX);
  if (!label || !question || BANNED.test(`${label} ${question}`)) return null;
  const rawId = typeof o.id === "string" ? o.id.trim().toLowerCase() : "";
  const id = ID_PATTERN.test(rawId) ? rawId : `c${index + 1}`;
  const answer = cleanSlot(o.answer, CONDITION_ANSWER_MAX);
  return { id, label, question, why: cleanSlot(o.why, CONDITION_WHY_MAX), status: answer ? "answered" : "open", answer };
}

function readItems(raw: unknown): ConditionItem[] {
  const list = record(raw).conditions;
  if (!Array.isArray(list)) return [];
  const out: ConditionItem[] = [];
  list.forEach((entry, index) => {
    const item = readItem(entry, index);
    if (item && !out.some((x) => x.id === item.id || x.label === item.label)) out.push(item);
  });
  return out;
}

/** 브랜드·예산처럼 문구가 정해진 조건. 이미 들은 값이 있으면 답한 것으로 둔다. */
function fixedItem(base: typeof BRAND_BASE, ...values: string[]): ConditionItem {
  const answer = cleanSlot(values.find((v) => v.trim() !== "") ?? "", CONDITION_ANSWER_MAX);
  return { ...base, status: answer ? "answered" : "open", answer };
}

/** 글 모델을 못 썼을 때의 기본 조건. */
const FALLBACK_ITEMS: ConditionItem[] = [
  { id: "usage", label: "주된 용도", question: "주로 어떤 일에 쓰실 거예요?", why: "용도에 맞는 제품을 찾으려고요", status: "open", answer: "" },
  { id: "must", label: "꼭 필요한 점", question: "꼭 필요한 점이 있으세요?", why: "빠지면 안 되는 것을 챙기려고요", status: "open", answer: "" },
];

/**
 * 조건표를 만든다. raw는 글 모델의 답({digital, conditions})이고, 못 받았으면 null이다.
 * 디지털 기기(와 기본표)는 브랜드를 묻는다. 예산은 언제나 둔다. 둘을 합쳐 CONDITION_MAX_INITIAL개를 넘지 않는다.
 */
export function createBoard(raw: unknown, seed: PlanSeed): ConditionBoard {
  const planned = readItems(raw);
  const fromModel = planned.length > 0;
  const brandPlanned = planned.find((x) => x.id === BRAND_ID);
  const budgetPlanned = planned.find((x) => x.id === BUDGET_ID);
  const wantBrand = !fromModel || record(raw).digital === true || brandPlanned !== undefined || seed.brand.trim() !== "";

  const fixed: ConditionItem[] = [];
  if (wantBrand) fixed.push(fixedItem(BRAND_BASE, seed.brand, brandPlanned?.answer ?? ""));
  fixed.push(fixedItem(BUDGET_BASE, seed.budget, budgetPlanned?.answer ?? ""));

  const inferred = (fromModel ? planned : FALLBACK_ITEMS)
    .filter((x) => x.id !== BRAND_ID && x.id !== BUDGET_ID)
    .slice(0, CONDITION_MAX_INITIAL - fixed.length)
    .map((x) => ({ ...x }));

  // 글 모델 없이 만든 표에서는 덧붙이는 질문도 만들지 않는다(같은 실패를 한 번 더 기다리지 않게).
  return { product: cleanSlot(seed.product, SLOT_MAX.product), items: [...inferred, ...fixed], followupDone: !fromModel };
}

export function nextCondition(board: ConditionBoard): ConditionItem | null {
  return board.items.find((x) => x.status === "open") ?? null;
}

/**
 * 모델이 넘긴 답을 적는다. answers: [{id, status: "answered"|"unknown", value}], stop: 남은 질문을 그만.
 * 모르는 id는 버린다. 이미 적은 조건도 다시 적을 수 있다(고쳐 말한 경우). 값이 비면 unknown이다.
 */
export function applyAnswers(board: ConditionBoard, args: unknown): ConditionBoard {
  const o = record(args);
  const answers = Array.isArray(o.answers) ? o.answers.map(record) : [];
  let items = board.items.map((item) => {
    const hit = [...answers].reverse().find((a) => a.id === item.id);
    if (!hit) return item;
    const value = hit.status === "unknown" ? "" : cleanSlot(hit.value, CONDITION_ANSWER_MAX);
    return { ...item, status: (value ? "answered" : "unknown") as ConditionStatus, answer: value };
  });
  const stop = o.stop === true;
  if (stop) items = items.map((x) => (x.status === "open" ? { ...x, status: "skipped" as const } : x));
  return { ...board, items, followupDone: board.followupDone || stop };
}

/** 남은 질문이 없고, 이용자가 알려 준 용도 같은 답이 있어 덧붙일 질문을 한 번 알아볼 만한가. */
export function needsFollowup(board: ConditionBoard): boolean {
  return (
    !board.followupDone &&
    nextCondition(board) === null &&
    board.items.some((x) => x.status === "answered" && x.id !== BRAND_ID && x.id !== BUDGET_ID)
  );
}

/** 덧붙일 조건을 더한다(최대 CONDITION_MAX_FOLLOWUP). 못 받았거나 겹치면 더하지 않는다. */
export function addFollowup(board: ConditionBoard, raw: unknown): ConditionBoard {
  const extra = readItems(raw)
    .filter(
      (x) =>
        x.status === "open" && x.id !== BRAND_ID && x.id !== BUDGET_ID &&
        !board.items.some((y) => y.id === x.id || y.label === x.label || y.question === x.question),
    )
    .slice(0, CONDITION_MAX_FOLLOWUP);
  return { ...board, items: [...board.items, ...extra], followupDone: true };
}

/** 모델에게 돌려주는 도구 결과. 다음 질문 하나만 알려 준다. */
export function boardOutput(board: ConditionBoard, reconfirm = false): object {
  const next = nextCondition(board);
  if (next) {
    return {
      ok: true,
      next: { id: next.id, question: next.question, why: next.why },
      remaining: board.items.filter((x) => x.status === "open").length,
    };
  }
  return reconfirm ? { ok: true, done: true, reconfirm: true } : { ok: true, done: true };
}

/** 덧붙일 질문을 알아볼 때 글 모델에게 주는 "이미 들은 내용". */
export function heardFromBoard(board: ConditionBoard): string {
  return board.items
    .filter((x) => x.status !== "open" && x.status !== "skipped")
    .map((x) => `${x.label}: ${x.answer || UNKNOWN_ANSWER}`)
    .join(", ");
}

/** 확인해 읽고 봉사자에게 보낼 조건. 예산은 예산 칸으로 따로 가므로 뺀다. */
export function conditionAnswers(board: ConditionBoard): LiveConditionAnswer[] {
  return board.items
    .filter((x) => x.id !== BUDGET_ID && (x.status === "answered" || x.status === "unknown"))
    .map((x) => ({ label: x.label, answer: x.answer || UNKNOWN_ANSWER }));
}

export function boardBudget(board: ConditionBoard): string {
  const item = board.items.find((x) => x.id === BUDGET_ID);
  return item?.status === "answered" ? cleanSlot(item.answer, SLOT_MAX.budget) : "";
}
