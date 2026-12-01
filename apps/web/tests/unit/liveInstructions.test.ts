import { describe, expect, it } from "vitest";
import { COMMANDS } from "@/lib/liveCommands";
import {
  LIVE_CHAT_INSTRUCTIONS,
  LIVE_NAME_ASK_BLOCK,
  LIVE_NAME_BLOCK,
  liveChatInstructions,
  liveRealtimeInstructions,
  LIVE_COMMON_INSTRUCTIONS,
  LIVE_REALTIME_BODY,
  LIVE_REALTIME_INSTRUCTIONS,
  LIVE_TOOLS,
} from "@/lib/liveInstructions";

// /live 지시문과 Realtime 도구 정의. 설계서 11절, 7.5절, 16.1절.

type Tool = {
  type: string;
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: boolean;
  };
};
const tools = LIVE_TOOLS as Tool[];
const tool = (name: string) => tools.find((t) => t.name === name)!;

describe("공통 지시문", () => {
  it("질문 끝에 '이제 천천히 답변해 주세요.'를 덧붙이고 '네,'로 시작해 되짚으라고 한다(띵 소리가 안 들릴 때도 말할 때와 들은 때를 알게)", () => {
    for (const text of [LIVE_COMMON_INSTRUCTIONS, LIVE_CHAT_INSTRUCTIONS, LIVE_REALTIME_INSTRUCTIONS]) {
      expect(text).toContain('맨 끝에 꼭 "이제 천천히 답변해 주세요."라고 그대로 덧붙입니다');
      expect(text).toContain('"네,"로 시작해');
    }
  });
  it("모을 항목과 금지 낱말 규칙이 들어 있다", () => {
    for (const word of ["원하는 제품", "알고 싶은 정보", "원하는 옵션", "전화번호", "봉사자가 찾아서"]) {
      expect(LIVE_COMMON_INSTRUCTIONS).toContain(word);
    }
  });

  it("'헤드셋'이라는 낱말이 어느 지시문에도 없다", () => {
    for (const text of [LIVE_COMMON_INSTRUCTIONS, LIVE_CHAT_INSTRUCTIONS, LIVE_REALTIME_INSTRUCTIONS]) {
      expect(text).not.toContain("헤드셋");
    }
  });

  it("'반드시', '절대'를 쓰지 않는다(Realtime 프롬프트 가이드)", () => {
    for (const text of [LIVE_COMMON_INSTRUCTIONS, LIVE_CHAT_INSTRUCTIONS, LIVE_REALTIME_INSTRUCTIONS]) {
      expect(text).not.toContain("반드시");
      expect(text).not.toContain("절대");
    }
  });

  it("COMMANDS의 대표 낱말이 모두 들어 있다", () => {
    const representative = ["다시", "천천히", "빠르게", "도움말", "잠깐", "그만"];
    const all = COMMANDS.flatMap((c) => c.words);
    for (const word of representative) {
      expect(all).toContain(word);
      expect(LIVE_COMMON_INSTRUCTIONS).toContain(`"${word}"`);
    }
  });

  it("요약은 AI가 말하지 않고 앱이 읽는다", () => {
    expect(LIVE_COMMON_INSTRUCTIONS).toContain("당신은 요약을 직접 말하지 않습니다");
    expect(LIVE_COMMON_INSTRUCTIONS).toContain("등록됐다는 말은 하지 않습니다");
  });
});

describe("글자판 꼬리", () => {
  it("공통 + 빈 줄 + 꼬리이고 상태 4개가 있다", () => {
    expect(LIVE_CHAT_INSTRUCTIONS.startsWith(`${LIVE_COMMON_INSTRUCTIONS}\n\n`)).toBe(true);
    const tail = LIVE_CHAT_INSTRUCTIONS.slice(LIVE_COMMON_INSTRUCTIONS.length + 2);
    for (const status of ["asking", "confirming", "done", "ended"]) expect(tail).toContain(status);
    expect(tail).toContain("[출력 형식]");
  });

  it("summary 칸이 없다", () => {
    expect(LIVE_CHAT_INSTRUCTIONS).not.toContain("summary");
  });

  it("실시간판 꼬리의 도구 이름은 들어 있지 않다", () => {
    for (const name of ["confirm_request", "register_request", "end_conversation"]) {
      expect(LIVE_CHAT_INSTRUCTIONS).not.toContain(name);
    }
  });
});

describe("실시간판 꼬리", () => {
  it("실시간판 본문 + 빈 줄 + 꼬리이고 도구 이름 5개가 있다", () => {
    expect(LIVE_REALTIME_INSTRUCTIONS.startsWith(`${LIVE_REALTIME_BODY}\n\n`)).toBe(true);
    const tail = LIVE_REALTIME_INSTRUCTIONS.slice(LIVE_REALTIME_BODY.length + 2);
    for (const name of ["plan_conditions", "record_answers", "confirm_request", "register_request", "end_conversation"]) {
      expect(tail).toContain(name);
    }
    expect(tail).toContain("[도구]");
  });

  it("실시간판 본문은 글자판 공통과 [모을 것]만 다르다", () => {
    const outside = (text: string) => [text.slice(0, text.indexOf("[모을 것]")), text.slice(text.indexOf("[항목에 적는 법]"))];
    expect(outside(LIVE_REALTIME_BODY)).toEqual(outside(LIVE_COMMON_INSTRUCTIONS));
    expect(LIVE_COMMON_INSTRUCTIONS).not.toContain("plan_conditions");
    expect(LIVE_REALTIME_BODY).toContain("조건을 직접 지어내 묻지 않습니다");
    expect(LIVE_REALTIME_BODY).toContain("화면 읽기 프로그램, 장애, 시력은 묻지 않습니다");
    expect(LIVE_REALTIME_BODY).not.toContain("세 가지를 차례로 모읍니다");
    // '다음' 방식에서는 답 끝에 "다음"이 붙는다. "다음"만 말했을 때에만 모른다고 적어야 한다.
    expect(LIVE_REALTIME_BODY).toContain('"다음", "다음 단계", "넘어가"라고만 한 때도 같습니다');
    expect(LIVE_REALTIME_BODY).toContain('답 뒤에 "다음"을 붙여 말하면 차례를 넘기겠다는 뜻입니다');
  });

  it("글자판 출력 형식은 들어 있지 않다", () => {
    expect(LIVE_REALTIME_INSTRUCTIONS).not.toContain("[출력 형식]");
    expect(LIVE_REALTIME_INSTRUCTIONS).not.toContain("summary");
  });
});

describe("LIVE_TOOLS(7.5절)", () => {
  it("도구 이름이 순서대로 다섯 개다", () => {
    expect(tools.map((t) => t.name)).toEqual(["plan_conditions", "record_answers", "confirm_request", "register_request", "end_conversation"]);
    for (const t of tools) {
      expect(t.type).toBe("function");
      expect(t.description.length).toBeGreaterThan(0);
      expect(t.parameters.type).toBe("object");
      expect(t.parameters.additionalProperties).toBe(false);
    }
  });

  it("confirm_request의 required가 네 칸이고 summary가 없다", () => {
    const t = tool("confirm_request");
    expect(t.parameters.required).toEqual(["product", "info", "options", "budget"]);
    expect(Object.keys(t.parameters.properties)).toEqual(["product", "info", "options", "budget"]);
    expect(Object.keys(t.parameters.properties)).not.toContain("summary");
    for (const prop of Object.values(t.parameters.properties) as { type: string }[]) {
      expect(prop.type).toBe("string");
    }
  });

  it("register_request와 end_conversation의 properties는 빈 객체다", () => {
    expect(tool("register_request").parameters.properties).toEqual({});
    expect(tool("end_conversation").parameters.properties).toEqual({});
  });
});

describe("성함 여쭙기(LIVE_ASK_NAME)", () => {
  it("꺼져 있으면 지시문이 그대로다", () => {
    expect(liveChatInstructions(false)).toBe(LIVE_CHAT_INSTRUCTIONS);
    expect(liveRealtimeInstructions(false)).toBe(LIVE_REALTIME_INSTRUCTIONS);
  });

  it("켜면 원래 지시문 뒤에 성함 블록만 붙는다(글자판은 여쭙기, 실시간판은 받기)", () => {
    expect(liveChatInstructions(true)).toBe(`${LIVE_CHAT_INSTRUCTIONS}

${LIVE_NAME_ASK_BLOCK}`);
    expect(liveRealtimeInstructions(true)).toBe(`${LIVE_REALTIME_INSTRUCTIONS}

${LIVE_NAME_BLOCK}`);
  });

  it("글자판: 저장 사실을 알리고, 한 번만 묻고, 항목에 넣지 않고, 연락처는 계속 묻지 않는다", () => {
    for (const piece of [
      "이 대화는 서비스 개선을 위해 글자로 저장돼요. 성함을 말씀해 주시겠어요?",
      "한 번만 여쭙니다",
      "어느 항목에도 넣지 않습니다",
      "전화번호, 주소, 결제 정보는 지금처럼 묻지 않습니다",
      "[하지 않는 것]",
    ]) {
      expect(LIVE_NAME_ASK_BLOCK).toContain(piece);
    }
  });

  it("실시간판: 앱이 첫 안내에서 이미 여쭈었으니 다시 묻지 않고, 성함을 들으면 고맙다고 한 뒤 제품을 묻는다", () => {
    for (const piece of [
      "앱이 첫 안내에서",
      "저장 알림과 성함 질문을 당신이 다시 말하지 않습니다",
      "님, 고맙습니다",
      "어느 항목에도 넣지 않습니다",
      "전화번호, 주소, 결제 정보는 지금처럼 묻지 않습니다",
      "[하지 않는 것]",
    ]) {
      expect(LIVE_NAME_BLOCK).toContain(piece);
    }
  });

  it("다른 지시문과 같은 낱말 규칙을 지킨다('반드시', '절대', '헤드셋' 없음)", () => {
    for (const block of [LIVE_NAME_BLOCK, LIVE_NAME_ASK_BLOCK]) {
      for (const word of ["반드시", "절대", "헤드셋"]) expect(block).not.toContain(word);
    }
  });
});
