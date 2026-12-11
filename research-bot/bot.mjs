// 텔레그램 봇에 메시지가 오면 수익화 리서치를 돌려 결과를 보낸다.
// GitHub Actions에서 몇 분마다 실행된다. 상태는 Telegram 자체(getUpdates offset)와 seen-urls.txt에 둔다.
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID?.trim();
const TG = `https://api.telegram.org/bot${TOKEN}`;
const SEEN_FILE = new URL("./seen-urls.txt", import.meta.url);
const PROMPT_FILE = new URL("./prompt.md", import.meta.url);

if (!TOKEN) throw new Error("TELEGRAM_BOT_TOKEN 시크릿이 없습니다.");

async function tg(method, body) {
  const res = await fetch(`${TG}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`Telegram ${method} 실패: ${json.description}`);
  return json.result;
}

// 텔레그램 메시지 한도(4096자)에 맞춰 줄 단위로 나눠 보낸다.
async function send(chatId, text) {
  const chunks = [];
  let cur = "";
  for (const line of text.split("\n")) {
    if ((cur + "\n" + line).length > 3900) {
      if (cur) chunks.push(cur);
      cur = line.slice(0, 3900);
    } else {
      cur = cur ? cur + "\n" + line : line;
    }
  }
  if (cur) chunks.push(cur);
  for (const c of chunks) {
    await tg("sendMessage", { chat_id: chatId, text: c, disable_web_page_preview: true });
  }
}

function buildPrompt() {
  const now = new Date(Date.now() + 9 * 3600 * 1000); // KST
  const today = now.toISOString().slice(0, 10);
  const seen = fs.existsSync(SEEN_FILE) ? fs.readFileSync(SEEN_FILE, "utf8").trim() : "";
  return fs
    .readFileSync(PROMPT_FILE, "utf8")
    .replaceAll("{{TODAY}}", today)
    .replaceAll("{{YEAR}}", today.slice(0, 4))
    .replaceAll("{{MONTH}}", String(Number(today.slice(5, 7))))
    .replaceAll("{{SEEN_URLS}}", seen || "(없음)");
}

async function research() {
  const client = new Anthropic();
  const messages = [{ role: "user", content: buildPrompt() }];
  let response;
  // 서버 도구(웹 검색/페치)가 길어지면 pause_turn으로 멈추므로 이어서 요청한다.
  for (let i = 0; i < 8; i++) {
    const stream = client.beta.messages.stream({
      model: "claude-opus-5-5",
      max_tokens: 64000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high" },
      tools: [
        { type: "web_search_20260318", name: "web_search", max_uses: 30 },
        { type: "web_fetch_20260318", name: "web_fetch", max_uses: 20 },
      ],
      messages,
    });
    response = await stream.finalMessage();
    if (response.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: response.content });
  }
  if (response.stop_reason === "refusal") {
    throw new Error(`모델이 요청을 거절했습니다: ${response.stop_details?.explanation ?? ""}`);
  }
  // 마지막 텍스트 블록 묶음이 보고 본문이다.
  const text = response.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  if (!text) throw new Error(`보고 본문이 비었습니다 (stop_reason: ${response.stop_reason}).`);
  return text;
}

function rememberUrls(report) {
  const urls = report.match(/https?:\/\/[^\s)\]>"']+/g) ?? [];
  if (!urls.length) return;
  const old = fs.existsSync(SEEN_FILE) ? fs.readFileSync(SEEN_FILE, "utf8").split("\n").filter(Boolean) : [];
  const all = [...new Set([...old, ...urls])].slice(-500); // 프롬프트가 너무 길어지지 않게 최근 500개만
  fs.writeFileSync(SEEN_FILE, all.join("\n") + "\n");
}

const updates = await tg("getUpdates", { timeout: 0, allowed_updates: ["message"] });
if (!updates.length) {
  console.log("새 메시지 없음");
  process.exit(0);
}
// 다음 offset으로 한 번 더 호출하면 받은 업데이트가 확인 처리되어 다시 오지 않는다.
await tg("getUpdates", { offset: updates.at(-1).update_id + 1, timeout: 0 });

const msgs = updates.map((u) => u.message).filter(Boolean);

if (!CHAT_ID) {
  // 첫 설정용: 채팅방 ID를 알려 주기만 한다.
  for (const m of msgs) {
    await send(m.chat.id, `이 채팅방 ID: ${m.chat.id}\nGitHub 저장소 시크릿 TELEGRAM_CHAT_ID에 이 값을 넣으면 조사가 동작합니다.`);
  }
  process.exit(0);
}

const mine = msgs.filter((m) => String(m.chat.id) === CHAT_ID);
if (!mine.length) {
  console.log("허용된 채팅방의 메시지 없음");
  process.exit(0);
}

await send(CHAT_ID, "조사를 시작합니다. 10~20분쯤 걸립니다.");
try {
  const report = await research();
  await send(CHAT_ID, report);
  rememberUrls(report);
} catch (err) {
  await send(CHAT_ID, `조사 실패: ${err.message}`);
  throw err;
}
