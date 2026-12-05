// Copy this file to secrets.h (same folder) and fill in your values.
// secrets.h is in .gitignore so passwords never reach the public repo.
#pragma once

#define WIFI_SSID "your-wifi"
#define WIFI_PASS "your-password"

// NETPIE 2020 (https://netpie.io) -> Device -> Key
// Leave NETPIE_CLIENT_ID empty to run without cloud (serial only).
#define NETPIE_CLIENT_ID ""
#define NETPIE_TOKEN     ""
#define NETPIE_SECRET    ""

// Optional Telegram push alert (talk to @BotFather to get a bot token,
// then send your bot a message and read chat_id from
// https://api.telegram.org/bot<TOKEN>/getUpdates). Leave empty to disable.
#define TELEGRAM_BOT_TOKEN ""
#define TELEGRAM_CHAT_ID   ""
