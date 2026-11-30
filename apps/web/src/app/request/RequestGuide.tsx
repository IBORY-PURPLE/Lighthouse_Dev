import Link from "next/link";
import styles from "./request.module.css";

/** 상품 요청 안내. 시작은 /live로 페이지를 옮겨 한다(PR #73까지와 같은 길. 제자리 시작은 2026-11-30 실기기에서 통화가 되지 않아 되돌림). */
export function RequestGuide({ manual, live }: { manual: boolean; live: boolean }) {
  const commands = [
    ["대화 끝내기", "‘끝내기’라고 말하면 대화를 끝내요."],
    ["다음 단계로 이동", manual
      ? "답변을 마치고 ‘다음’이라고 말하면 다음 질문으로 넘어가요."
      : "답변을 마치고 잠시 기다리면 다음 질문으로 넘어가요."],
    ["다시 듣기", "‘다시’라고 말하면 방금 들은 말을 다시 들어요."],
    ["말하기 속도 변경", "‘천천히’, ‘빠르게’, ‘보통’이라고 말하면 도우미의 말 빠르기가 바뀌어요."],
    ["대화 잠시 멈추기", "‘잠깐’이라고 말하면 대화가 멈춰요. 다시 시작하려면 ‘계속하기’를 눌러요."],
    ["최종 요청 보내기", "요약을 다 들은 뒤 ‘네, 보내 주세요’라고 말하면 봉사자에게 요청을 보내요."],
  ] as const;

  return (
    <main className={styles.guide} aria-labelledby="request-title">
      <Link className={styles.back} href="/">뒤로 돌아가기</Link>
      <h1 id="request-title">상품 요청</h1>
      <p>AI 음성 도우미에게 원하는 상품을 말씀해 주세요. 마이크 사용을 묻는 창이 뜨면 허용을 선택해 주세요.</p>

      <section aria-labelledby="command-title">
        <h2 id="command-title">지금 말로 쓸 수 있는 명령</h2>
        <p>마이크가 듣는 동안 아래 명령어를 사용할 수 있어요.</p>
        <ul className={styles.commands} role="list">
          {commands.map(([title, description]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{description}</p>
            </li>
          ))}
        </ul>
      </section>

      {live ? (
        // Link가 아닌 a: 화면 안 이동이 아니라 /live를 새로 불러온다(73까지와 같은 시작 조건).
        <a className={styles.start} href="/live">음성 요청 시작하기</a>
      ) : (
        <p>지금은 음성 도우미를 쓸 수 없어요.</p>
      )}
    </main>
  );
}
