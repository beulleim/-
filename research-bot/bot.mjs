// 텔레그램 봇에 메시지가 오면 수익화 리서치를 돌려 결과를 보낸다.
// GitHub Actions에서 몇 분마다 실행된다. 상태는 Telegram 자체(getUpdates offset)와 seen-urls.txt에 둔다.
import { spawnSync } from "node:child_process";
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

// Claude Code를 구독 토큰(CLAUDE_CODE_OAUTH_TOKEN)으로 실행한다. API 요금이 아니라 구독 사용 한도에서 차감된다.
// 한도를 지키려고 웹 도구만 허용하고, 모델과 1회 사용량 상한(환산 달러)을 건다.
function research() {
  const model = process.env.RESEARCH_MODEL || "sonnet";
  const budget = process.env.MAX_BUDGET_USD || "1.5";
  const out = spawnSync(
    "npx",
    [
      "claude", "-p",
      "--model", model,
      "--output-format", "json",
      "--max-budget-usd", budget,
      "--allowedTools", "WebSearch", "WebFetch",
      "--permission-mode", "dontAsk",
    ],
    { input: buildPrompt(), encoding: "utf8", maxBuffer: 50 * 1024 * 1024, timeout: 40 * 60 * 1000 },
  );
  if (out.error) throw out.error;
  let result;
  try {
    result = JSON.parse(out.stdout);
  } catch {
    throw new Error(`Claude Code 출력 해석 실패 (종료코드 ${out.status}): ${(out.stderr || out.stdout).slice(-500)}`);
  }
  console.log(`subtype=${result.subtype} turns=${result.num_turns} 환산비용=$${result.total_cost_usd}`);
  const text = (result.result ?? "").trim();
  if (result.subtype === "error_max_budget_usd") {
    throw new Error(`1회 사용량 상한($${budget} 환산)에 닿아 중단했습니다. MAX_BUDGET_USD를 올리거나 조사량을 줄이세요.`);
  }
  if (result.is_error || !text) throw new Error(`조사 실패: ${result.subtype} ${text.slice(0, 300)}`);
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
