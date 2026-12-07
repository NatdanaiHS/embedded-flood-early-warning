# CLAUDE.md: Flood Early-Warning Node

Final Project ของวิชา 2110366 Embedded System Lab I (จุฬาฯ, ภาค 1/2569) กลุ่ม [29] ปูนกินหมาก
สมาชิก: Kritarat Moonmanee 6732001821, Natdanai Hirunsirikul 6732012721, Puntawit Masun 6732028821, Piranat Wadlom 6732031621
อาจารย์: อ.ดร.พิชญะ สิทธิอำมร

**กำหนดส่ง 8 ธ.ค. 2569 เวลา 08:00** ใน MCV (worksheet "Final Project Submission"): ไฟล์รายงาน + ZIP โค้ดหรือลิงก์ GitHub
นำเสนอวันเดียวกันตั้งแต่ 09:00 กลุ่มละ 10 นาที (เดโม 4 นาที) สมาชิกต้องมาครบ
ข้อกำหนดรายงาน: อย่างน้อย 4 หน้า และสมาชิกแต่ละคนเขียนบทบาทของตัวเองอย่างน้อย 1 หน้า

เริ่มอ่านที่ `SETUP.md` (วิธีตั้งเครื่อง + รายการที่ยังค้าง) และ `README.md` (ภาพรวมระบบ, UART protocol, wiring, demo script)

## กติกาการทำงานกับผู้ใช้

- **ตอบเป็นภาษาไทย** ใช้ภาษาเรียบ ๆ แบบนิสิตเขียนเอง ไม่ใช้คำแปลกหรือสำนวนวิชาการเกินจริง
  ศัพท์เทคนิคใช้ภาษาอังกฤษตามที่พูดกันจริง (noise, buffer, main loop, generate code)
  รายงานและรูปต้องไม่ดูเหมือนทำด้วย AI (รูปวาดด้วย TikZ ลายเส้นแบบเอกสารวิศวะ)
- ผู้ใช้อยากให้ทำให้เยอะที่สุดเท่าที่ทำได้ ส่วนรหัสผ่านและการสมัครบริการผู้ใช้ทำเอง
- ผู้ใช้ใช้ STM32CubeIDE ต่อไป (ไม่ย้ายไป PlatformIO สำหรับฝั่ง STM32)
- **ห้ามพิมพ์หรือ commit ความลับ**: `esp32/include/secrets.h` (WiFi, NETPIE Client ID/Token/Secret) ถูก gitignore
  ห้ามแสดงค่าในแชท ใน log หรือใน PR ถ้าต้องใช้ ให้อ่านเข้าตัวแปรใน shell แล้วไม่ echo
- ก่อน push ให้ grep ดูว่าไม่มี key หลุดในไฟล์ที่ track
- commit และ push เฉพาะตอนผู้ใช้สั่ง
- ถ้าข้อมูลส่วนไหนไม่รู้ (เช่นใครทำส่วนไหน) ให้เว้นไว้เป็นไฮไลต์เหลือง `[[...]]` อย่าเดา

## ระบบ (สรุปสั้น)

HC-SR04 (PB10 TRIG, PB4 ECHO) + water sensor (PA0 ADC) + KY-012 buzzer (PB5) ต่อกับ STM32 Nucleo-F411RE
STM32 กรอง (median5 + EMA 0.3), คำนวณระดับน้ำ, rate (หน้าต่าง 30 s), ETA, state machine NORMAL/WATCH/ALERT + hysteresis
ส่ง JSON ทาง USART1 (PA9 TX, PA10 RX, 115200) ทุก 500 ms ให้ ESP32-S3 (UART1 RX=GPIO18, TX=GPIO17)
ESP32-S3 ต่อ WiFi + MQTT ไป NETPIE (device alias `node`) เขียน device shadow ทุก 2 s และรับคำสั่งที่ `@msg/cmd`
(PING, MUTE, UNMUTE, TEST, ZERO, CFG h warn crit) ส่งต่อให้ STM32
Dashboard ชื่อ "Flood Early Warning" อยู่บน NETPIE (dashlet/Freeboard) ข้อความบนหน้าใช้ภาษาอังกฤษล้วน
ส่วนแสดงผลเป็น HTML widget อันเดียว โค้ดอยู่ที่ `docs/netpie/monitor-widget.html` (แก้แล้วต้องวางใน NETPIE ใหม่เอง
ห้ามใช้ backtick ในไฟล์ เพราะ NETPIE ครอบทั้งไฟล์ด้วย template literal) ปุ่มคำสั่ง 4 ปุ่มเป็น Button widget ปกติ

ค่าเริ่มต้น: ความสูงติดตั้ง 300 mm, warn 80 mm, crit 150 mm, rate_warn 20 mm/min, wet threshold ADC 1500

## โครงสร้างโฟลเดอร์

| ที่ไหน | คืออะไร |
|---|---|
| `stm32/` | โปรเจกต์ STM32CubeIDE ครบ (import ได้เลย) โค้ดของเราอยู่ใน `Core/Src/app.c`, `Core/Inc/app.h` |
| `esp32/` | โปรเจกต์ PlatformIO (`src/main.cpp`) `include/secrets.h` ไม่อยู่ใน git |
| `docs/wiring.html` | ผังต่อสายบน breadboard |
| `docs/report/report.docx`, `report.pdf` | รายงานฉบับสุดท้ายที่ส่ง (แก้ใน Word แล้ว ไม่ตรงกับ `build_report.js`) |
| `docs/report/fig/*.tex` | รูปในรายงานวาดด้วย TikZ แล้วสร้างเป็น `docs/report/img/*.png` |
| `docs/report/build_report.js` | สคริปต์สร้าง `report.docx` (ข้อความทั้งหมดอยู่ในตัวแปร `body`) |

## ข้อควรระวังเวลาแก้รายงาน

- `report.docx` ถูกแก้ใน Word จนเป็นฉบับสุดท้ายแล้ว **ห้ามรัน `node build_report.js` ทับ**
  (สคริปต์สร้างไฟล์ใหม่ทั้งไฟล์ และไม่รู้ว่าใน Word ถูกแก้อะไรไปบ้าง)
  ถ้าต้องแก้เล็กน้อยในไฟล์ที่ถูกแก้แล้ว ให้แก้ XML ในตัว docx (unpack, แก้ `word/document.xml`, zip กลับ) แทน
- รูป: แก้ `fig/<ชื่อ>.tex` แล้วรัน `node fig/build_figs.js <ชื่อ>` ต้องมี XeLaTeX, `pdftoppm` และฟอนต์ TH SarabunPSK
  ค่าตัวเลขในรูป (เกณฑ์ 8/15 cm, hysteresis 1 cm, EMA 0.3, ฯลฯ) ต้องตรงกับ `app.c` เสมอ ถ้าเปลี่ยนโค้ดต้องเปลี่ยนรูปด้วย
- Word ตัดคำไทยเองไม่ได้ถ้าไม่มี Thai proofing สคริปต์เลยแทรก zero-width space ระหว่างคำ (`thaiBreak()` ใน `build_report.js`)
  ถ้าเขียนข้อความใหม่ใน Word ตรง ๆ ไม่ต้องสนใจเรื่องนี้
- ตรวจหน้าตาไฟล์ด้วยการแปลงเป็น PDF จาก Word จริง (ไม่ใช่เครื่องมืออื่น) แล้วดูทุกหน้า

## ข้อควรระวังเรื่องฮาร์ดแวร์ (เจอมาแล้ว)

- น้ำเคยหกใส่ breadboard: ราง GND ล่างซ้ายเสีย ตอนนี้ใช้ GND ล่างขวา อาการตอนเสียคือ buzzer ไม่ดังและ water sensor อ่านค่า 2300–4094
  (ค่าปกติตอนแห้งคือ 8–10) ถ้าเจออาการนี้ให้เช็ค GND ก่อน
- ESP32-S3 มี USB 2 ช่อง ช่อง "USB" (native) ใช้ดู log ช่อง "COM" ใช้ flash บอร์ดอาจค้างหลังสลับสาย ให้กด RST
- Build ESP32 บน Windows ต้อง path สั้น หรือตั้ง `PLATFORMIO_WORKSPACE_DIR`
- MUTE จะถูกล้างเองตอนสถานะแย่ลงหรือกลับเป็น NORMAL (ตั้งใจให้เป็นแบบนั้น ดู `app.c`)
- NETPIE dashboard: ถ้าปุ่มไม่ส่งคำสั่ง ให้รีโหลดหน้า (MQTT ของหน้าหลุด) และดู `last_cmd` ใน shadow ว่าคำสั่งถึงบอร์ดไหม
