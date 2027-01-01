# Configuration

All settings are environment variables. Docker Compose reads them from `.env`, and so do the `yarn` commands. After a change, run `docker compose up --detach`.

| Setting | Default | Meaning |
| --- | --- | --- |
| `TELEGRAM_TOKEN` | required | Bot token from [@BotFather](https://t.me/BotFather). Anyone who has it controls your bot |
| `WEBHOOK_URL` | empty | Empty for long polling. For a [webhook](deployment.md#webhook), the public https address of the bot |
| `WEBHOOK_SECRET` | empty | Required with `WEBHOOK_URL`. Telegram sends it with each update, and the bot refuses updates without it. 1-256 characters from `A-Z a-z 0-9 _ -` |
| `HOST`, `PORT` | `127.0.0.1`, `8081` | Where the bot listens for the webhook and the health check |
| `COMPOSE_FILE` | `compose.yaml:compose.mysql.yaml` in `.env.example` | Read by Docker Compose. The second file adds a MySQL. Remove the line to use [your own](deployment.md#use-your-own-mysql) |
| `DB_HOST`, `DB_PORT` | `127.0.0.1`, `3306` | MySQL or MariaDB server. With the bundled MySQL, change `DB_PORT` if 3306 is taken |
| `DB_USERNAME`, `DB_PASSWORD` | required, empty | Database login |
| `DB_SCHEMA` | `telegram_bot` | Database name |
| `WARNING_POLL_SECONDS` | `60` | Seconds between checks for weather warnings |
| `CACHE_DIR` | a temporary folder | Radar images of the last 24 hours. The Docker image uses a volume |
| `TELEGRAM_API_ROOT` | Telegram's | Address of another Bot API server, for tests |

The bundled MySQL reads `DB_USERNAME`, `DB_PASSWORD` and `DB_SCHEMA` only when it starts for the first time. To change the password later, change it in MySQL too.

## Stickers

Under a new warning, the bot can send a sticker. The ids are in `src/hko/stickers.json`, by HKO warning code. **Telegram accepts a sticker id only from the bot that received it, so the ids in this repository don't work for your bot.** Your bot then sends the text without a sticker and logs one message for each id until it restarts.

- To turn stickers off, replace the file's content with `{}`.
- To use your own, stop your bot, send it the sticker, and read the `file_id` from this command. It works only without a webhook.

  ```sh
  curl "https://api.telegram.org/bot<token>/getUpdates"
  ```

Then rebuild: `docker compose up --detach --build`.

## Command list in Telegram

To let Telegram suggest commands, send `/setcommands` to [@BotFather](https://t.me/BotFather), choose your bot, and paste:

```
start - Main menu
subscribe - Get HKO weather warnings
unsubscribe - Stop getting HKO weather warnings
check - Weather warnings in force
radar - Radar image
radara - Radar animation
weatherphoto - Weather photos by location
weatherstation - 分區天氣, readings and graphs
local - Local forecast
tips - Special weather tips
satimage - Satellite image
lightning - Lightning count
upperair - Temperature and dew point by height
tdcam - Traffic cameras
bbi - KMB interchange discounts
help - All commands
```
