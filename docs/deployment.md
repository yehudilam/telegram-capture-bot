# Deployment

The [readme](../readme.md#host-your-own) has the short way. This page covers the rest. The bot needs Linux, because it shares the server's network (`network_mode: host`).

- [With Ansible](#with-ansible)
- [Use your own MySQL](#use-your-own-mysql)
- [Webhook](#webhook)
- [Update, back up and remove](#update-back-up-and-remove)
- [Problems](#problems)

## With Ansible

The playbook sets up a Debian or Ubuntu server over SSH. You need Ansible and git on your own computer.

```sh
cd ansible
cp inventory.example.ini inventory.ini     # your server
cp vars.example.yml vars.yml               # your settings
ansible-vault encrypt vars.yml
ansible-playbook -i inventory.ini playbook.yml --ask-vault-pass
```

If your SSH user isn't root and `sudo` asks for a password, add `--ask-become-pass`.

It installs Docker if that is missing, writes `.env`, builds the image, creates the tables, and starts the bot. It deploys the **last commit** on your computer, not uncommitted changes. git ignores `inventory.ini` and `vars.yml`.

| Variable | Meaning |
| --- | --- |
| `telegram_token` | Token from BotFather |
| `webhook_url`, `webhook_secret` | Empty for long polling, or see [Webhook](#webhook) |
| `bot_port` | Port on 127.0.0.1 for the webhook and the health check |
| `db_name`, `db_user`, `db_password` | Database. The password needs at least 12 letters, digits, `_` or `-` |
| `bundled_mysql` | `true` runs a MySQL in Docker. `false` uses the one on the server |
| `create_database` | With `bundled_mysql: false`, creates the database and user by running `mysql` as root |
| `import_subscribers_from` | Only for [moving from the older bot](migrate-from-telegram-capture-info.md) |
| `app_dir` | Folder on the server |

## Use your own MySQL

MySQL 8.4 and MariaDB LTS are tested.

1. Create the database and user:

   ```sql
   CREATE DATABASE telegram_bot CHARACTER SET utf8mb4;
   CREATE USER 'telegram_bot'@'localhost' IDENTIFIED BY '...';
   GRANT ALL ON telegram_bot.* TO 'telegram_bot'@'localhost';
   ```

2. Remove `COMPOSE_FILE` from `.env`, and set the `DB_` settings.

The bot doesn't use TLS to the database, so keep it on the same machine or a private network. On another machine, MySQL 8's default login (`caching_sha2_password`) is refused without TLS.

## Webhook

By default the bot asks Telegram for new messages (long polling). That needs nothing from your server. With a webhook, Telegram calls your server instead, which needs a domain with a valid https certificate.

1. Set `WEBHOOK_URL`, such as `https://example.com/bot`, and `WEBHOOK_SECRET`, from `openssl rand -hex 32`.
2. Proxy that address to the bot. Telegram calls `WEBHOOK_URL` + `/webhook`. For nginx:

   ```nginx
   location /bot/ {
       proxy_pass http://127.0.0.1:8081/;
   }
   ```

   For Caddy, which also gets the certificate:

   ```
   example.com {
       reverse_proxy /bot/* 127.0.0.1:8081
   }
   ```

3. Restart the bot. It registers the webhook at start.

To check it, open `https://api.telegram.org/bot<token>/getWebhookInfo`. To go back to long polling, empty `WEBHOOK_URL` and restart.

## Update, back up and remove

- **Update:** `git pull`, then `docker compose up --detach --build --wait`. With Ansible, pull on your computer and run the playbook again. New migrations run at start.
- **Back up** the bundled MySQL. Subscribers and warning history are the only data that can't be pulled again:

  ```sh
  docker compose exec -T mysql sh -c 'mysqldump --no-tablespaces -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' > backup.sql
  ```

- **Refresh the lists now:** `docker compose exec bot node scripts/sync.js`
- **Stop:** `docker compose down`. Adding `--volumes` also **deletes the bundled database**.

## Problems

| What you see | Likely cause |
| --- | --- |
| `401: Unauthorized` in the logs | `TELEGRAM_TOKEN` is wrong |
| `409: Conflict` | Another copy of the bot is running with the same token |
| `EADDRINUSE` | Something else uses `PORT` |
| `port is already allocated` for MySQL | The server has a MySQL already. Change `DB_PORT`, or use your own MySQL |
| `Access denied for user` | The password in `.env` changed after the bundled MySQL was first started |
| The bot is `unhealthy` | HKO hasn't been checked for 10 minutes. The logs say why |
| `Kept the old ...` | A source returned far fewer entries than before, so the bot kept its list. If the change is real, empty that table and refresh the lists |
| Warnings come without stickers | See [Stickers](configuration.md#stickers) |
