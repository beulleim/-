// Telegram 웹훅 → GitHub Actions 중계. 허용된 채팅방에 메시지가 오면 research-bot 워크플로를 1회 실행한다.
export default {
  async fetch(req, env) {
    if (req.method !== "POST") return new Response("ok");
    if (req.headers.get("x-telegram-bot-api-secret-token") !== env.WEBHOOK_SECRET) {
      return new Response("forbidden", { status: 403 });
    }
    const update = await req.json();
    const msg = update.message;
    if (!msg) return new Response("ok");

    const say = (text) =>
      fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: msg.chat.id, text }),
      });

    // ALLOWED_CHAT_ID를 정하기 전에는 채팅방 ID만 알려 준다.
    if (!env.ALLOWED_CHAT_ID) {
      await say(`이 채팅방 ID: ${msg.chat.id}\nWorker의 ALLOWED_CHAT_ID에 이 값을 넣으면 조사가 동작합니다.`);
      return new Response("ok");
    }
    if (String(msg.chat.id) !== String(env.ALLOWED_CHAT_ID)) return new Response("ok");

    const res = await fetch(
      `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/research-bot.yml/dispatches`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${env.GITHUB_TOKEN}`,
          accept: "application/vnd.github+json",
          "user-agent": "research-bot-relay",
          "content-type": "application/json",
        },
        body: JSON.stringify({ ref: env.GITHUB_REF }),
      },
    );
    if (!res.ok) await say(`조사 시작 실패: GitHub ${res.status}`);
    return new Response("ok");
  },
};
