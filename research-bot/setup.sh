#!/usr/bin/env bash
# 내 컴퓨터에서 한 번 실행하는 설정 스크립트.
# 사전 준비: node, gh(`gh auth login`), wrangler 로그인(`npx wrangler login`)
#
# 1단계: TELEGRAM_BOT_TOKEN=... GITHUB_TOKEN=... CLAUDE_CODE_OAUTH_TOKEN=... ./setup.sh
# 2단계: 봇 채팅방에 아무 메시지나 보내 채팅방 ID를 받은 뒤  ./setup.sh chat <채팅방ID>
set -euo pipefail
cd "$(dirname "$0")/worker"
REPO="beulleim/-"

if [ "${1:-}" = "chat" ]; then
  CHAT_ID="${2:?채팅방 ID를 넣으세요}"
  sed -i.bak "s/^ALLOWED_CHAT_ID = \"[^\"]*\"/ALLOWED_CHAT_ID = \"$CHAT_ID\"/" wrangler.toml && rm -f wrangler.toml.bak
  npx wrangler deploy
  gh secret set TELEGRAM_CHAT_ID --repo "$REPO" --body "$CHAT_ID"
  echo "완료. 이제 봇 채팅방에 메시지를 보내면 조사가 1회 실행됩니다."
  exit 0
fi

: "${TELEGRAM_BOT_TOKEN:?}" "${GITHUB_TOKEN:?}" "${CLAUDE_CODE_OAUTH_TOKEN:?}"
WEBHOOK_SECRET="$(openssl rand -hex 24)"

OUT="$(npx wrangler deploy 2>&1 | tee /dev/stderr)"
URL="$(echo "$OUT" | grep -oE 'https://[^ ]+\.workers\.dev' | head -1)"
[ -n "$URL" ] || { echo "Worker 주소를 찾지 못했습니다."; exit 1; }

printf %s "$TELEGRAM_BOT_TOKEN" | npx wrangler secret put TELEGRAM_BOT_TOKEN
printf %s "$GITHUB_TOKEN"       | npx wrangler secret put GITHUB_TOKEN
printf %s "$WEBHOOK_SECRET"     | npx wrangler secret put WEBHOOK_SECRET

gh secret set TELEGRAM_BOT_TOKEN      --repo "$REPO" --body "$TELEGRAM_BOT_TOKEN"
gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo "$REPO" --body "$CLAUDE_CODE_OAUTH_TOKEN"

curl -fsS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
  --data-urlencode "url=$URL" --data-urlencode "secret_token=$WEBHOOK_SECRET" \
  --data-urlencode 'allowed_updates=["message"]'
echo
echo "1단계 완료. 봇 채팅방에 메시지를 보내 채팅방 ID를 받은 뒤: ./setup.sh chat <채팅방ID>"
