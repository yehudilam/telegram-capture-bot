# Moving from telegram-capture-info

This is only for people who ran the older bot, telegram-capture-info. If you start fresh, skip it.

The new bot can use the same token and the same MySQL server, with a schema of its own. It only reads the old schema.

1. In `ansible/vars.yml`, set `bundled_mysql: false` and set `import_subscribers_from` to the old schema (`DB_SCHEMA` in the old `.env`).
2. For a webhook, set `webhook_url` to the old address **without** the `/bot<token>` part. If the web server already proxies that address to port 8081, it needs no change.
3. Stop the old bot **and its cron jobs**. If `hko/hko-cron2.js` keeps running with the same token, subscribers get every warning twice.
4. Run the playbook, then send `/check` to the bot.

Without Ansible, run the bot once to create the tables, then copy the subscribers as MySQL root:

```sql
INSERT IGNORE INTO telegram_bot.subscribers (chat_id, username)
SELECT chat_id, username FROM <old schema>.chats
WHERE status = 'active' AND chat_id IS NOT NULL;
```

The stickers keep working if you keep the token.

## Go back

Run `docker compose down` for the new bot, then start the old bot and its cron jobs. The old bot sets its own webhook at start.

## What is different

- Not included: `/traffic`, `/tkwvec`, phone notifications through Firebase and the good visibility alert.
- `/upperair` no longer needs Chrome.
- Station, photo and camera lists are pulled daily and no longer have to be filled in by hand.
