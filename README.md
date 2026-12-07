# Flood Early-Warning Node — Embedded System Lab I (2110366) Final Project

Group [29] ปูนกินหมาก

STM32 Nucleo-F411RE reads the sensors and decides the alarm state.
An ESP32 bridges it to WiFi and the NETPIE cloud.

```
 HC-SR04 ──┐                      USART1 115200        WiFi / MQTT
 Water  ───┼──► STM32F411RE  ◄──────────────────►  ESP32  ◄─────────►  NETPIE dashboard
 Buzzer ◄──┘   (filter, rate,    JSON telemetry  ►        @msg/cmd ◄    + Telegram alert
               ETA, state)       ◄ commands
```

## What it does (the parts that make it more than "a sensor + buzzer")

| Feature | Where |
|---|---|
| Contactless water level from HC-SR04 (median-of-5 + EMA filter) | STM32 |
| Second sensor (water probe) confirms that water reached the ground | STM32 |
| Rate of rise (cm/min) over a 30 s window | STM32 |
| **ETA until the critical level** at the current rate ("flooding in ~4 min") | STM32 |
| NORMAL → WATCH → ALERT state machine with hysteresis | STM32 |
| Buzzer pattern per state (beep every 2 s / fast siren), LD2 mirrors it | STM32 |
| Remote commands: `MUTE`, `UNMUTE`, `TEST`, `ZERO` (calibrate), `CFG h warn crit` | Cloud → ESP32 → STM32 |
| Live dashboard (NETPIE shadow), alert message on every state change | ESP32 |
| Telegram push notification (optional) | ESP32 |
| STM32 link watchdog (`stm32_online=false` after 3 s of silence) | ESP32 |

## Repository layout

```
stm32/                   complete STM32CubeIDE project (open with File > Import > Existing Projects)
stm32/flood_node.ioc     CubeMX configuration (pins, USART1, ADC1, TIM2)
stm32/Core/Src/app.c     all our STM32 logic (HAL); main.c only calls app_init() / app_loop()
esp32/                   PlatformIO project for the ESP32-S3 bridge
esp32/include/secrets.example.h   copy to secrets.h and fill in (secrets.h is git-ignored)
docs/wiring.html         wiring guide for the single breadboard
docs/report/             final report (report.docx, report.pdf) + TikZ figures and the scripts that build them
SETUP.md                 how to continue the work on another computer
CLAUDE.md                notes for Claude Code (project context, rules, how to rebuild the report)
```

**New machine? Read [SETUP.md](SETUP.md).**

## 1. Tools (Windows)

| Tool | Status / how |
|---|---|
| VS Code + PlatformIO extension | already installed |
| PlatformIO platforms `ststm32`, `espressif32` | already installed |
| STM32CubeIDE **2.2.0** (version used in the course; also installs the ST-LINK USB driver) | st.com → STM32CubeIDE → Windows installer |
| STM32CubeMX **6.18 or later** (separate app since CubeIDE 2.0) | st.com → STM32CubeMX → Windows installer |
| ESP32 USB driver | plug the board in; if no COM port appears, install the CP210x (Silicon Labs) or CH340/CH343 (WCH) driver, depending on the chip next to the USB port |

> **Long-path note:** if `pio run` fails with `WinError 206 filename too long`,
> the project folder path is too long. Move the project to a short path such as
> `D:\CODE\embedded-final`, or build with
> `$env:PLATFORMIO_WORKSPACE_DIR="C:\pio-ws\esp32"; pio run`.

## 2. STM32 — STM32CubeIDE 2.2.0 project

The finished project is already in `stm32/`: in CubeIDE use **File → Import →
Existing Projects into Workspace**, select the `stm32` folder, then Build and
Run. The rest of this section is only needed if you want to **recreate the
CubeMX project from scratch**.

Since CubeIDE 2.0, CubeMX is **not** inside the IDE any more: configure and
generate in CubeMX, then import into CubeIDE. Keep the project path free of
spaces and Thai characters (e.g. `C:\ST\workspace\flood_node`).

1. **STM32CubeMX → Access to Board Selector → NUCLEO-F411RE**, answer
   *Yes* to "initialize all peripherals in default mode"
   (this gives USART2 = ST-LINK VCP and LD2 = PA5).
2. In the Pinout view set:

| Pin | Nucleo header | Mode | User label |
|---|---|---|---|
| PA0 | A0 | `ADC1_IN0` | `WATER_ADC` |
| PB10 | D6 | `GPIO_Output` | `US_TRIG` |
| PB4 | D5 | `GPIO_Input` | `US_ECHO` |
| PB5 | D4 | `GPIO_Output` | `BUZZER` |
| PA9 | D8 | `USART1_TX` | |
| PA10 | D2 | `USART1_RX` | |

3. Peripheral settings:
   * **USART1**: Asynchronous, 115200 8N1, NVIC → *USART1 global interrupt* ✔
   * **TIM2**: Clock Source = Internal Clock (prescaler/period can stay default,
     `app_init()` sets TIM2 to a 1 MHz free-running counter itself)
   * **ADC1**: IN0, 12-bit, single conversion (defaults are fine)
4. Project Manager → Toolchain/IDE = **STM32CubeIDE** → **GENERATE CODE**.
   In CubeIDE: **File → Import → Existing Projects into Workspace** and pick
   the generated folder. (After re-generating in CubeMX later, press **F5** in
   CubeIDE to refresh.)
5. Copy `app.h` → `Core/Inc`, `app.c` → `Core/Src`.
6. In `main.c` (inside the USER CODE blocks so CubeMX regeneration keeps them):

```c
/* USER CODE BEGIN Includes */
#include "app.h"
/* USER CODE END Includes */
...
  /* USER CODE BEGIN 2 */
  app_init();
  /* USER CODE END 2 */
  while (1)
  {
    /* USER CODE END WHILE */
    /* USER CODE BEGIN 3 */
    app_loop();
  }
```

7. Build and Run. Open the ST-LINK COM port at 115200 to see the telemetry
   lines (same lines go to the ESP32).

## 3. ESP32 bridge (PlatformIO)

```powershell
cd esp32
copy include\secrets.example.h include\secrets.h   # then edit WiFi / NETPIE keys
pio run -t upload             # ESP32-S3 (our board, default)
pio run -e esp32dev -t upload # classic ESP32
pio device monitor
```

Anything you type in the monitor (e.g. `TEST`, `CFG 30 8 15`) is forwarded to
the STM32, so the UART link can be tested before the cloud is set up.

### NETPIE setup
1. netpie.io → create Project → create Device → copy Client ID / Token / Secret
   into `secrets.h`.
2. Device → Shadow will show `level_cm`, `rate_cm_min`, `eta_min`, `state_text`…
3. Dashboard (datasource name `dash`, device alias `node`):
   - one **HTML** widget (height 11): paste the whole of
     `docs/netpie/monitor-widget.html` into its HTML field. It shows state, level,
     time to critical, rise rate, probe, distance and a 5-minute level chart.
   - **Button** widgets that run `#["node"].publishMsg("cmd","TEST")`, and the same
     with `MUTE`, `UNMUTE`, `ZERO`.

   The 8 cm / 15 cm thresholds are written at the top of the widget script. Change
   them there too if you change them with `CFG`.

### Testing the time-to-critical countdown
The countdown only exists while the level is **below 15 cm and rising**. A hand put
in front of the sensor jumps straight past 15 cm ("Reached") and removing it reads
as falling, so test with a slow rise:
1. Sensor about 30 cm above the empty container (or a table), then press `ZERO`.
2. Pour slowly, or lift a flat book toward the sensor about 1 cm every 10 s.
3. After a few seconds the countdown appears and counts down to 15 cm.

## 4. Wiring

| From | To | Note |
|---|---|---|
| HC-SR04 VCC | 5 V rail | HC-SR04 needs 5 V |
| HC-SR04 TRIG | PB10 (D6) | 3.3 V trigger is fine |
| HC-SR04 ECHO | PB4 (D5), direct | ECHO is 5 V, but PB4 is 5 V tolerant (FT) on the F411. If ECHO is ever moved to a non-FT pin use a 1 kΩ / 2 kΩ divider |
| Water sensor + / − / S | 3.3 V / GND / PA0 (A0) | |
| KY-012 S / + / − | PB5 (D4) / 3.3 V / GND | active buzzer |
| STM32 PA9 (TX) | ESP32-S3 GPIO18 (RX) | both 3.3 V logic (classic ESP32: GPIO16) |
| STM32 PA10 (RX) | ESP32-S3 GPIO17 (TX) | |
| **GND** | **GND of every board** | common ground is required |

Power: MB102 breadboard module gives the 5 V / 3.3 V rails; the mini buck
module can step a higher supply (e.g. 9–12 V) down to 5 V.

## 5. UART protocol (one line each, `\n` terminated)

STM32 → ESP32 every 500 ms:

```json
{"dist":1234,"lvl":456,"rate":12,"eta":300,"wet":1830,"st":1,"mute":0,"up":42}
```
`dist`/`lvl` in mm, `rate` mm/min, `eta` seconds to critical (−1 = not rising),
`wet` raw 12-bit ADC, `st` 0 NORMAL / 1 WATCH / 2 ALERT.

ESP32 → STM32 commands: `PING`, `MUTE`, `UNMUTE`, `TEST` (1 s beep),
`ZERO` (current distance becomes the dry floor), `CFG <height_cm> <warn_cm> <crit_cm>`.
Replies look like `{"ack":"CFG","h":300,"warn":80,"crit":150}`.

## 6. Demo script (4 min)

1. Show dashboard: NORMAL, level ≈ 0. Press **Zero level** while the container is empty.
2. Pour water slowly → level climbs, rise rate shows, "Time to critical" counts down,
   state WATCH (short beep every 2 s) once the level passes 8 cm or rises fast.
3. Water reaches the probe and the level is above 8 cm (or the level passes 15 cm)
   → ALERT siren. Press **Mute buzzer** on the dashboard.
4. Unplug the STM32 TX → ESP32 RX wire → within 3 s the dashboard shows NO LIVE DATA /
   STM32 offline, while the STM32 keeps measuring and alarming on its own. Plug it back.

Telegram is optional and off unless `TELEGRAM_*` is set in `secrets.h`.
