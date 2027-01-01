-- New table names, so this can run in a schema that still has the old bot's tables.
-- Nothing here drops or changes an old table.

CREATE TABLE IF NOT EXISTS subscribers (
  chat_id BIGINT PRIMARY KEY,
  username VARCHAR(255) NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) DEFAULT CHARSET = utf8mb4;

-- One row for each time a warning was in force. ended_at is NULL while it still is.
-- active_key equals warning_key while in force and NULL after, so the unique key
-- allows only one active row for each kind of warning.
CREATE TABLE IF NOT EXISTS weather_warnings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  warning_key VARCHAR(16) NOT NULL,
  active_key VARCHAR(16) NULL UNIQUE,
  code VARCHAR(16) NOT NULL,
  name VARCHAR(255) NOT NULL,
  issued_at DATETIME NOT NULL,
  expires_at DATETIME NULL,
  ended_at DATETIME NULL,
  missed_polls TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) DEFAULT CHARSET = utf8mb4;

-- Messages to push, saved together with the change that caused them,
-- so a restart in the middle of a push does not lose a message.
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  chat_id BIGINT NOT NULL,
  code VARCHAR(16) NOT NULL,
  action ENUM('issue', 'change', 'cancel') NOT NULL,
  text VARCHAR(1000) NOT NULL,
  status ENUM('pending', 'sent', 'failed') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TIMESTAMP NULL,
  KEY status_id (status, id)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS kmb_interchanges (
  id INT AUTO_INCREMENT PRIMARY KEY,
  route1 VARCHAR(16) NOT NULL,
  route1_bound CHAR(1) NOT NULL,
  route1_dest VARCHAR(255) NOT NULL,
  route2 VARCHAR(16) NOT NULL,
  route2_dest VARCHAR(255) NOT NULL,
  discount TEXT NOT NULL,
  KEY routes (route1, route2)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS traffic_cameras (
  camera_key VARCHAR(16) PRIMARY KEY,
  region VARCHAR(64) NOT NULL,
  district VARCHAR(64) NOT NULL,
  description VARCHAR(255) NOT NULL,
  KEY area (region, district)
) DEFAULT CHARSET = utf8mb4;

-- type is temp, wind, visibility, pressure or solarRadiation.
CREATE TABLE IF NOT EXISTS weather_stations (
  type VARCHAR(16) NOT NULL,
  code VARCHAR(16) NOT NULL,
  name VARCHAR(64) NOT NULL,
  PRIMARY KEY (type, code)
) DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS weather_photos (
  code VARCHAR(16) PRIMARY KEY,
  name VARCHAR(64) NOT NULL
) DEFAULT CHARSET = utf8mb4;

-- When each list was last pulled from its source.
CREATE TABLE IF NOT EXISTS list_syncs (
  name VARCHAR(32) PRIMARY KEY,
  synced_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) DEFAULT CHARSET = utf8mb4;
