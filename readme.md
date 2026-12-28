# Telegram capture bot

Hong Kong weather warnings, weather info, KMB interchange discounts and traffic cameras on Telegram.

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

## How it works

- **Warnings:** every minute the bot reads HKO's warning summary and compares it with the `weather_warnings` table. Each new, changed or ended warning is saved together with one queued message for each subscriber, and the queue is sent right after. If HKO is down or its answer looks wrong, nothing changes. A warning that disappears without a cancel notice ends after two polls in a row without it.
- **Lists:** weather stations, photo locations, traffic cameras and KMB interchanges are pulled from their sources every day. A failed pull is retried every hour, and a list that suddenly halves is refused. To pull them all now, run `npm run sync`, or `docker compose exec bot node scripts/sync.js`.
- **Database:** files in `migrations/` are applied in order at start. They never drop a table.

## Deploy to a VPS

This needs a Debian or Ubuntu server with MySQL or MariaDB on it, and Ansible on your own computer.

```sh
cd ansible
cp inventory.example.ini inventory.ini
cp vars.example.yml vars.yml          # fill in
ansible-vault encrypt vars.yml
ansible-playbook -i inventory.ini playbook.yml --ask-vault-pass
```

The playbook installs Docker if it's missing, creates the database and its user, writes `.env`, then builds and starts the bot. Run it again to deploy a newer commit.

Without Ansible, create the database yourself, copy `.env.example` to `.env`, fill it in, and run `docker compose up --detach --build`.

```sql
CREATE DATABASE telegram_bot CHARACTER SET utf8mb4;
CREATE USER 'telegram_bot'@'localhost' IDENTIFIED BY '...';
GRANT ALL ON telegram_bot.* TO 'telegram_bot'@'localhost';
```

### Webhook

Telegram calls `WEBHOOK_URL` + `/webhook`. The web server must pass that on to `127.0.0.1:8081`. If it already proxies `/node/` for the old bot, nothing needs to change. For nginx:

```nginx
location /node/ {
    proxy_pass http://127.0.0.1:8081/;
}
```

### Replace the old bot

The new bot uses the same token, so the two can't run together.

1. Set `import_subscribers_from` in `vars.yml` to the old schema, such as `hkowarning`.
2. Stop the old bot **and its cron jobs**. If `hko-cron2.js` keeps running, subscribers get every warning twice.
3. Run the playbook. The warnings already in force at the first start are saved without a push.
4. Send `/check` to the bot.

To go back, stop the new bot with `docker compose down` and start the old one, which sets its own webhook. Its database isn't changed.

## Develop

Needs Node 22.12 or later, and ffmpeg.

```sh
npm install
cp .env.example .env   # leave WEBHOOK_URL empty for long polling, and use a test bot's token
npm start
npm test
```

The database tests are skipped unless you point them at a server. They delete and create a schema named `bot_test`.

```sh
docker run -d -e MYSQL_ROOT_PASSWORD=test -p 127.0.0.1:3307:3306 mysql:8.4
TEST_DB_PORT=3307 TEST_DB_PASSWORD=test npm test
```
