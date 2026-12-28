# Telegram capture bot

A Telegram bot for Hong Kong: weather warnings pushed as they change, weather information, KMB interchange discounts and traffic cameras. Fork it and host your own.

| Command | What it does |
| --- | --- |
| `/subscribe`, `/unsubscribe`, `/check` | HKO weather warnings: get them pushed, stop them, or list those in force |
| `/radar_64`, `/radara_64_10` | Radar image, and animation of the last 10 or 20 images (64, 128 or 256 km) |
| `/weatherphoto` | Weather photos by location |
| `/weatherstation` | 分區天氣: current readings, maps and station graphs |
| `/local`, `/tips` | Local forecast and special weather tips |
| `/satimage`, `/lightning`, `/upperair` | Satellite image, lightning counts, upper-air graph |
| `/tdcam` | Transport Department traffic cameras |
| `/bbi 1A`, `/bbi 1A 2` | KMB interchange discounts |
| `/start`, `/help` | Menu and command list |

## Host your own

You need a Linux machine with [Docker](https://docs.docker.com/engine/install/), including Docker Compose. You don't need a domain, an open port or a database.

1. Create a bot: send `/newbot` to [@BotFather](https://t.me/BotFather) and copy the token.
2. Get the code and its settings file:

   ```sh
   git clone https://github.com/<you>/telegram-capture-bot.git
   cd telegram-capture-bot
   cp .env.example .env
   ```

3. In `.env`, set `TELEGRAM_TOKEN` to the token and `DB_PASSWORD` to a new password, such as the output of `openssl rand -hex 24`.
4. Start it:

   ```sh
   docker compose up --detach --build --wait
   ```

5. Send `/start` to your bot. The station, camera and KMB lists fill up within a minute or so.

If something is wrong, look at `docker compose logs bot`. Never commit `.env`, because it holds your token.

## Documentation

- [Configuration](docs/configuration.md): every setting, stickers, and the command list for BotFather
- [Deployment](docs/deployment.md): Ansible, your own MySQL, webhooks, updates, backups and problems
- [Development](docs/development.md): how the bot works, its tables and data sources, tests, and adding a command
- [Moving from telegram-capture-info](docs/migrate-from-telegram-capture-info.md): only for people who ran the older bot

## Data and license

The code is under the [ISC license](LICENSE). The data isn't part of it and belongs to its sources. This bot isn't run or endorsed by any of them.

- **Hong Kong Observatory:** free non-commercial use is allowed under [its conditions](https://www.hko.gov.hk/en/appweb/applink.htm), which include credit to the source. [Commercial use](https://www.hko.gov.hk/en/appweb/commercial.htm) needs its written permission.
- **Transport Department:** published on DATA.GOV.HK under [its terms](https://data.gov.hk/en/terms-and-conditions).
- **KMB:** read from files that KMB's website uses. They aren't a documented public API and may change without notice.

Read the terms yourself before you run a public bot. `/help` credits the sources, so please keep that text.
