# Development

## Run it on your computer

You need Node 22.12 or later, yarn, ffmpeg, and a MySQL or MariaDB. Use a separate bot token for tests.

The yarn release that the project uses is in `.yarn/releases`, and any installed `yarn` command switches to it by itself. If you have none, run `npm install --global yarn`. Packages go to `node_modules`, not Plug'n'Play.

```sh
yarn install
cp .env.example .env
yarn start
```

| Command | What it does |
| --- | --- |
| `yarn start` | Applies migrations and runs the bot |
| `yarn test` | Runs the tests. Those that need a database are skipped without one |
| `yarn migrate` | Only applies migrations |
| `yarn sync` | Pulls all lists again |

To run the database tests, point them at a server you can throw away. They delete and create a schema named `bot_test`.

```sh
docker run -d -e MYSQL_ROOT_PASSWORD=test -p 127.0.0.1:3307:3306 mysql:8.4
TEST_DB_PORT=3307 TEST_DB_PASSWORD=test yarn test
```

## Code

| Path | Content |
| --- | --- |
| `src/index.js` | Starts everything and the repeating jobs |
| `src/config.js` | Reads the settings |
| `src/server.js` | Webhook and `/health` |
| `src/telegram/` | Commands (`bot.js`) and buttons (`menus.js`) |
| `src/hko/` | Weather: warnings, notifications, radar, photos, stations, readings |
| `src/kmb/`, `src/td/` | KMB interchanges and traffic cameras |
| `src/lib/` | Database, migrations, HTTP, scheduling, list updates |
| `migrations/` | SQL files, each applied once, in name order |

## Jobs

| Job | How often | What it does |
| --- | --- | --- |
| Warning check | 60 seconds | Compares HKO's summary with the database and queues messages |
| Push | 5 seconds | Sends queued messages |
| List update | Hourly | Pulls each list that is more than 23 hours old |
| Clean-up | Hourly | Deletes old radar images and sent messages |

A job never overlaps itself: the next run waits until the last one ends.

## How warnings work

1. HKO's summary has one entry for each kind of warning, such as `WTCSGNL` for typhoon signals, with a `code` such as `TC3`.
2. `diffWarnings` in `src/hko/warnings.js` compares it with the rows that are in force:
   - not in the database: **issued**
   - another code, such as No. 3 to No. 8: **changed**, as one message
   - HKO says `CANCEL`: **ended**
   - missing without a `CANCEL`: **ended** after two polls in a row, in case one answer is bad
3. The change and one message for each subscriber are saved in the same transaction, so a restart in between loses nothing. If the bot stops right after sending a message, that message can be sent twice.
4. Messages that fail are tried again for up to an hour. People who blocked the bot are unsubscribed.

If HKO can't be reached or its answer has an unexpected form, the check fails and nothing changes. On the very first run, warnings already in force are saved without a message.

## Tables

| Table | Content |
| --- | --- |
| `subscribers` | Chats that get warnings. `active` is false after `/unsubscribe` |
| `weather_warnings` | One row for each time a warning was in force. `ended_at` is empty while it still is |
| `notifications` | Message queue. Sent messages are deleted after 30 days |
| `weather_stations`, `weather_photos`, `traffic_cameras`, `kmb_interchanges` | Lists that are pulled daily |
| `list_syncs`, `schema_migrations` | When lists were pulled, and which migrations have run |

## Data sources

| Data | Source |
| --- | --- |
| Warnings, forecast, tips, lightning | [HKO Open Data API](https://data.weather.gov.hk/weatherAPI/doc/HKO_Open_Data_API_Documentation.pdf) |
| District readings | CSV files under `data.weather.gov.hk/weatherAPI/hko_data/regional-weather/` |
| Radar, satellite, photos, station graphs, upper air | Images and files of the HKO website |
| Station and photo lists | Files behind HKO's [regional weather map](https://www.hko.gov.hk/en/wxinfo/awsgis/regional_portal.html). They are read as text and never run |
| Traffic cameras | [Traffic snapshot images](https://data.gov.hk/en-data/dataset/hk-td-tis_2-traffic-snapshot-images) on DATA.GOV.HK |
| KMB interchanges | `kmb.hk/storage/BBI_routeF1.js` and `BBI_routeB1.js` |

Only the first and the traffic cameras are documented for reuse. The others can change without notice. The addresses are in the file for each feature.

## Add a command

1. Put the code that gets the data in `src/hko/` or a new folder. Use `fetchJson`, `fetchText` or `fetchImage` from `src/lib/http.js`, which have a timeout and check the answer.
2. Add a function to `commands` in `src/telegram/bot.js`. Its name is the command, and it gets the chat context and a list of arguments. `/radara_64_10`, `/radara 64 10` and a button with `radara_64_10` all call `radara(ctx, ['64', '10'])`. An error is logged and the user is asked to try again later.
3. Add it to `HELP` in the same file, to `mainMenu` in `menus.js` if it needs a button, and to the list in [configuration.md](configuration.md#command-list-in-telegram).
4. For a list that changes over time, add a sync function to `src/syncs.js` and a table in a new migration. Don't edit a migration that has already been released.

Telegram allows 64 bytes of data on a button, and a Chinese character takes 3.
