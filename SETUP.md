# SETUP: ทำงานต่อบนเครื่องใหม่ (Windows)

ทำตามลำดับนี้ครั้งเดียว หลังจากนั้นใช้ git ปกติ (`git pull` / `git push`)

## 0. ของที่ต้องมี

| อะไร | ใช้ทำอะไร | หมายเหตุ |
|---|---|---|
| Git | clone / push | |
| STM32CubeIDE **2.2.0** | แก้โค้ดและ flash STM32 | ตัวติดตั้งมี driver ST-LINK มาให้ |
| VS Code + PlatformIO extension | build และ flash ESP32-S3 | หรือ `pip install platformio` |
| Node.js 20 ขึ้นไป | สร้างไฟล์รายงาน (.docx) | ใช้ `Intl.Segmenter` ตัดคำไทย ต้องเป็นเวอร์ชันใหม่ |
| MiKTeX หรือ TeX Live (XeLaTeX) | วาดรูปด้วย TikZ | ครั้งแรก MiKTeX จะขอลง package เพิ่ม ให้กด Install |
| poppler (`pdftoppm`) | แปลง PDF ของรูปเป็น PNG | `winget install poppler` หรือโหลดจาก github.com/oschwartz10612/poppler-windows แล้วเพิ่มลง PATH |
| ฟอนต์ **TH SarabunPSK** | รายงานและรูป | ติดตั้งให้ครบ 4 ไฟล์ (Regular, Bold, Italic, Bold Italic) คัดลอกไฟล์ .ttf จากเครื่องเดิมได้ (`%LOCALAPPDATA%\Microsoft\Windows\Fonts`, ไฟล์ชื่อ `THSarabun*.ttf`) หรือโหลดชุด "TH Sarabun PSK" จากเว็บฟอนต์ไทยแล้วคลิกขวา Install ถ้าเครื่องไม่มีฟอนต์นี้ Word จะสลับไปใช้ฟอนต์อื่นเอง |
| Microsoft Word | แก้รายงาน และ Save As เป็น PDF | |

ถ้าไม่แก้ตัวรูปหรือไม่สร้างรายงานใหม่ ไม่ต้องลง Node, LaTeX และ poppler
เพราะรูป PNG สำเร็จรูปอยู่ใน `docs/report/img/` แล้ว แก้รายงานใน Word ได้เลย

## 1. Clone

ใช้ path สั้น ๆ ไม่มีช่องว่างและไม่มีภาษาไทย เช่น `C:\dev\flood`
(ถ้า path ยาว PlatformIO จะ build ไม่ผ่านด้วย `WinError 206`)

```powershell
git clone https://github.com/NatdanaiHS/embedded-flood-early-warning C:\dev\flood
cd C:\dev\flood
```

## 2. STM32

1. เปิด STM32CubeIDE แล้วเลือก workspace เป็นโฟลเดอร์ที่ **ไม่ใช่** โฟลเดอร์ของ repo (เช่น `C:\ST\workspace`)
2. File → Import → General → **Existing Projects into Workspace**
3. Select root directory = `C:\dev\flood\stm32` แล้วกด Finish
   (อย่าติ๊ก "Copy projects into workspace" เพื่อให้แก้โค้ดแล้ว git เห็นเลย)
4. Project → Build Project ต้องผ่านโดยไม่มี error
5. เสียบ Nucleo ทาง USB แล้วกด Run (ปุ่มเขียว) เพื่อ flash

ถ้าจะเปลี่ยนขา/peripheral ให้เปิด `flood_node.ioc` ใน CubeIDE (มันเปิด CubeMX ให้)
แล้ว Generate Code โค้ดของเราอยู่ใน `Core/Src/app.c` และบรรทัดที่เรียก `app_init()` / `app_loop()`
ใน `main.c` อยู่ในบล็อก `USER CODE` จึงไม่ถูกเขียนทับ

## 3. ESP32-S3

1. เปิดโฟลเดอร์ `esp32` ใน VS Code (PlatformIO จะโหลด platform ให้เอง ครั้งแรกช้า)
2. สร้างไฟล์ `esp32/include/secrets.h` จาก `secrets.example.h` แล้วใส่ค่า:
   - ชื่อและรหัส WiFi
   - NETPIE Client ID / Token / Secret ของ device
   - (ไม่บังคับ) Telegram bot
3. Build และ flash:

```powershell
cd esp32
pio run                          # build อย่างเดียว
pio run -t upload                # flash (บอร์ด ESP32-S3 เป็นค่าเริ่มต้น)
pio device monitor               # ดู log (115200)
```

ข้อควรระวัง:
- `secrets.h` ถูก git ignore ไว้ **ห้าม commit** และห้ามส่งใน public chat
  ขอไฟล์จากเจ้าของ device ทางส่วนตัว หรือสร้าง device ใหม่บน NETPIE ของตัวเองก็ได้
- บอร์ดมี USB 2 ช่อง: ช่อง "COM" (CH343) และช่อง "USB" (native) log จะออกทางช่อง USB
  (`ARDUINO_USB_CDC_ON_BOOT=1`) ถ้า flash ไม่ติดให้ลองสลับช่อง
  ถ้าบอร์ดค้างหลังสลับสาย ให้กดปุ่ม RST
- ถ้า build ไม่ผ่านด้วย `WinError 206`: `$env:PLATFORMIO_WORKSPACE_DIR="C:\pio-ws\esp32"` แล้ว build ใหม่

## 4. NETPIE dashboard

Dashboard "Flood Early Warning" อยู่ในโปรเจกต์ NETPIE ของเจ้าของ device
คนอื่นเปิดดูได้ถ้าเจ้าของเชิญเข้าโปรเจกต์ (NETPIE → Project → Members)
หรือสร้าง dashboard ใหม่ตามหัวข้อ NETPIE setup ใน `README.md`

## 5. รายงาน (`docs/report/`)

ไฟล์หลักคือ `report.docx` (ฟอนต์ TH SarabunPSK) ตอนนี้เป็น**ฉบับสุดท้ายที่แก้ใน Word แล้ว** และมี `report.pdf` ที่ส่งจริงอยู่ข้างกัน
`build_report.js` เป็นฉบับร่างแรก ข้อความไม่ตรงกับฉบับสุดท้ายแล้ว

**แก้เนื้อหาใน Word ตรง ๆ ได้เลย** ส่วนที่ไฮไลต์เหลืองคือข้อมูลที่ยังต้องเติม
(รูปถ่าย, ภาพหน้าจอ dashboard, ผลทดสอบกับน้ำจริง 2 แถว, ตารางบทบาท และหน้าของแต่ละคนคนละ 1 หน้า)
เสร็จแล้ว Save As เป็น PDF แล้วส่งใน MCV (ช่อง Report)

> ⚠️ `build_report.js` สร้าง `report.docx` ใหม่ทั้งไฟล์ **ทับของเดิม**
> ถ้ามีคนแก้ใน Word ไปแล้ว อย่ารันสคริปต์นี้อีก ถ้ายังต้องการเปลี่ยนรูปหรือโครง
> ให้แก้รูป (ข้อ 5.1) แล้ว **วาง PNG ใหม่ใน Word เอง** หรือคัดลอกข้อความที่แก้ไว้ไปใส่ใน `build_report.js` ก่อน
> ตกลงกันในกลุ่มว่าใครเป็นคนถือไฟล์ `report.docx` ตัวจริง เพราะ git merge ไฟล์ Word ไม่ได้

### 5.1 แก้รูป (TikZ)

รูปทั้ง 5 อยู่ใน `docs/report/fig/*.tex` (`architecture`, `wiring`, `states`, `pipeline`, `sequence`)

```powershell
cd docs\report\fig
node build_figs.js              # สร้างทุกรูป -> ../img/*.png
node build_figs.js states       # สร้างเฉพาะรูป states
```

ถ้าขึ้น `FAIL` ให้เปิด `fig/build/<ชื่อรูป>.log` ดูบรรทัดที่ขึ้นต้นด้วย `!`
สาเหตุที่เจอบ่อยคือยังไม่ได้ลงฟอนต์ TH SarabunPSK หรือไม่มี `pdftoppm` ใน PATH

### 5.2 สร้าง report.docx ใหม่จากสคริปต์ (เฉพาะตอนยังไม่มีใครแก้ใน Word)

```powershell
cd docs\report
npm install                     # ครั้งแรกครั้งเดียว
node build_report.js            # -> report.docx
```

ข้อความทั้งหมดอยู่ใน `build_report.js` (ตัวแปร `body`) ข้อความในเครื่องหมาย `[[...]]` จะกลายเป็นไฮไลต์เหลือง
ภาพถ่ายและภาพหน้าจอที่ยังไม่มีใช้กรอบเปล่า (`photoBox`)

## 6. สถานะ (ณ 7 ธ.ค. 2569 คืนก่อนส่ง)

- [x] รายงานฉบับสุดท้าย `docs/report/report.docx` และ `report.pdf` (19 หน้า มีหน้าของทุกคน และภาพหน้าจอ dashboard ใหม่)
- [x] dashboard ใหม่บน NETPIE (`docs/netpie/monitor-widget.html`, ภาพ `docs/netpie/dashboard-*.png`)
- [x] ทดสอบ STM32 + ESP32 + NETPIE ทำงานครบกับบอร์ดจริง
- [ ] ส่งใน MCV ก่อน **8 ธ.ค. 2569 เวลา 08:00**: รายงาน PDF, ZIP โค้ด และลิงก์ GitHub แล้วกด Submit
- [ ] present 8 ธ.ค. 09:00–09:15 ห้อง 18-16 Track A จุด A1 (เดโม 4 นาที ตามหัวข้อ Demo script ใน README)
      ก่อนเดโมกด Zero level ตอนภาชนะว่าง และหลังจบต้องคืนบอร์ดกับ sensor ที่ยืมมา
- [ ] `docs/wiring.html` ยังไม่ได้บอกว่าราง GND ล่างซ้ายของ breadboard ตัวนี้เสียแล้ว (ใช้ GND ล่างขวาแทน)
