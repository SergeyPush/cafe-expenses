# Termos Cafe Report

Форма ежедневного кассового отчёта кафе. Отчёт сохраняется в Postgres (Neon) и отправляется в Telegram-группу.

**Стек:** React 19 + Vite + Tailwind, Vercel Functions (`api/`), Neon Postgres, Telegram Bot API.

## Как работает

- `POST /api/reports` — проверяет отчёт, сохраняет в таблицу `reports`, шлёт сводку в Telegram.
  Если Telegram недоступен, отчёт всё равно сохраняется (пользователь видит предупреждение).
- `GET /api/reports/last-income` — приход из последнего отправленного отчёта.
  Показывается как «Сума за вчорашній день» и подставляется в «Сума на початок дня» (можно изменить).
- Каждая отправка — новая строка; даты могут повторяться. Последний отчёт = наибольший `id`.
- В `reports` также лежит архив из старой Google-таблицы (заполнены `sheet_row`, `comment_raw`).

## Переменные окружения

Скопировать `.env.example` в `.env`. Те же переменные — в Vercel → Settings → Environment Variables.

| Переменная           | Что это                                   |
| -------------------- | ----------------------------------------- |
| `DATABASE_URL`       | Строка подключения Neon (pooled)          |
| `TELEGRAM_BOT_TOKEN` | Токен бота от @BotFather                  |
| `TELEGRAM_CHAT_ID`   | ID группы для отчётов                     |

## Команды

```sh
npm install
npm run dev        # форма + /api локально (Vite-плагин, Vercel CLI не нужен)
npm test           # тесты (БД и Telegram замоканы, секреты не нужны)
npm run lint
npm run build      # проверка типов + сборка

npm run db:init    # создать таблицы (идемпотентно)
npm run db:import  # залить архив из data/sheets-export.json — только ДО первого отчёта со страницы
```

`db:import` вставляет архив в порядке строк таблицы, чтобы `id` шли по хронологии.
После появления отчётов со страницы скрипт откажется добавлять новые архивные строки.

## Деплой

Vercel деплоит автоматически: ветки — preview, `master` — production.
CI (GitHub Actions) на каждый PR и push в `master` запускает lint, тесты и сборку.
