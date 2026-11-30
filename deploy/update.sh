#!/usr/bin/env bash
# Оновити бекенд на сервері до останньої версії з GitHub (гілка main).
# Запускає GitHub Actions після кожного push у main (див. .github/workflows/tests.yml),
# але можна й вручну: /opt/pygarden/deploy/update.sh
set -euo pipefail

# Увесь код — у функції: bash прочитає її повністю до запуску, тож git може
# спокійно оновити цей самий файл посеред виконання.
main() {
  cd /opt/pygarden
  # Два деплої одночасно не запускаємо: другий чекає на перший
  exec 9>/tmp/pygarden-deploy.lock
  flock 9

  # Копія бази перед оновленням — на випадок невдалої міграції
  if [ -n "$(docker compose ps --status running -q db)" ]; then
    deploy/backup.sh before-deploy
  fi

  git fetch --quiet origin main
  git reset --quiet --hard origin/main
  echo "Версія: $(git log --oneline -1)"

  docker compose up -d --build --remove-orphans
  # Прибрати старі образи й кеш збирання старший за тиждень, щоб не забивати диск
  docker image prune -f >/dev/null
  docker builder prune -f --filter until=168h >/dev/null

  # Переконатися, що API піднявся (міграції застосовуються під час запуску)
  for _ in $(seq 1 30); do
    if docker compose exec -T api python -c \
      "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health')" \
      2>/dev/null; then
      echo "API працює ✅"
      return 0
    fi
    sleep 2
  done
  echo "API не відповідає ❌ — останні логи:"
  docker compose logs --tail 50 api
  return 1
}

main "$@"
