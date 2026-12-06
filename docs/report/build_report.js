// Builds report.docx (TH SarabunPSK) from the figures in img/.
// Run: NODE_PATH=<folder with node_modules/docx> node build_report.js
// Yellow-highlighted text = information we do not have yet; fill it in Word.
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell,
  WidthType, BorderStyle, ShadingType, AlignmentType, HeadingLevel, PageBreak,
  LevelFormat, Footer, PageNumber, ExternalHyperlink, VerticalAlign, TabStopType,
} = require("docx");

const F = "TH SarabunPSK";
const MONO = "Consolas";
const BODY = 16;              // pt
const W = 9026;               // A4 text width in DXA with 1-inch margins
const IMG = path.join(__dirname, "img");
const REPO = "https://github.com/NatdanaiHS/embedded-flood-early-warning";

// ---------- small helpers ----------
const LANG = { value: "en-US", bidirectional: "th-TH" };
// Word only wraps Thai at spaces unless Thai proofing is installed, so put a
// zero-width space between Thai words (Node's ICU knows Thai word boundaries).
const TH = /[฀-๿]/;
const seg = new Intl.Segmenter("th", { granularity: "word" });
function thaiBreak(s) {
  let out = "", prev = "";
  for (const { segment } of seg.segment(s)) {
    if (prev && TH.test(prev.slice(-1)) && TH.test(segment[0])) out += "​";
    out += segment; prev = segment;
  }
  return out;
}
function r(text, o = {}) {
  return new TextRun({
    text: o.mono ? text : thaiBreak(text), font: o.mono ? MONO : F, size: (o.size || BODY) * 2,
    bold: !!o.b, italics: !!o.i, highlight: o.todo ? "yellow" : undefined,
    language: LANG,
  });
}
// mini markup: **bold**, [[todo]] (yellow), `code`
function runs(s, o = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\[\[[^\]]+\]\]|`[^`]+`)/g;
  let last = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(r(s.slice(last, m.index), o));
    const t = m[0];
    if (t.startsWith("**")) out.push(r(t.slice(2, -2), { ...o, b: true }));
    else if (t.startsWith("[[")) out.push(r("[" + t.slice(2, -2) + "]", { ...o, todo: true }));
    else out.push(r(t.slice(1, -1), { ...o, mono: true, size: (o.size || BODY) - 4 }));
    last = m.index + t.length;
  }
  if (last < s.length) out.push(r(s.slice(last), o));
  return out;
}
const P = (s, o = {}) => new Paragraph({
  children: runs(s, o),
  alignment: o.align || AlignmentType.BOTH,
  indent: o.noIndent ? undefined : { firstLine: 720 },
  spacing: { after: o.after ?? 80, line: 240 },
  keepNext: o.keepNext,
});
const Plain = (s, o = {}) => P(s, { ...o, noIndent: true });
const H1 = (s, pageBreak = false) => new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: pageBreak, children: [r(s, { size: 20, b: true })] });
const H2 = (s) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [r(s, { size: 18, b: true })] });
const bullet = (s, level = 0) => new Paragraph({ numbering: { reference: "bullets", level }, children: runs(s), spacing: { after: 40 } });
const num = (s, ref = "nums") => new Paragraph({ numbering: { reference: ref, level: 0 }, children: runs(s), spacing: { after: 40 } });
const code = (s) => new Paragraph({ children: [r(s, { mono: true, size: 10 })], indent: { left: 720 }, spacing: { after: 120 } });
const blank = () => new Paragraph({ children: [r("")] });

let figNo = 0, tabNo = 0;
function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), data: b };
}
function figure(name, caption, widthPx = 600) {
  const { w, h, data } = pngSize(path.join(IMG, name + ".png"));
  figNo++;
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 60 },
      children: [new ImageRun({ type: "png", data, transformation: { width: widthPx, height: Math.round(widthPx * h / w) } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 },
      children: [r(`รูปที่ ${figNo} `, { b: true, size: 14 }), ...runs(caption, { size: 14 })] }),
  ];
}
// empty frame where a photo / screenshot still has to go
function photoBox(todo, caption, heightTw = 4300) {
  figNo++;
  const bd = { style: BorderStyle.DASHED, size: 6, color: "808080" };
  return [
    new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [W], rows: [new TableRow({
      height: { value: heightTw, rule: "exact" },
      children: [new TableCell({ width: { size: W, type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER,
        borders: { top: bd, bottom: bd, left: bd, right: bd },
        children: [new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, children: runs(`[[${todo}]]`) })] })] })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 200 },
      children: [r(`รูปที่ ${figNo} `, { b: true, size: 14 }), ...runs(caption, { size: 14 })] }),
  ];
}
function table(caption, header, rows, widths, o = {}) {
  tabNo++;
  const sum = widths.reduce((a, b) => a + b, 0);
  const cw = widths.map((x) => Math.round(x * W / sum));
  cw[cw.length - 1] += W - cw.reduce((a, b) => a + b, 0);
  const bd = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
  const borders = { top: bd, bottom: bd, left: bd, right: bd };
  const cell = (txt, i, head) => new TableCell({
    width: { size: cw[i], type: WidthType.DXA }, borders,
    shading: head ? { type: ShadingType.CLEAR, fill: "E7E6E6", color: "auto" } : undefined,
    margins: { top: 30, bottom: 30, left: 90, right: 90 },
    children: String(txt).split("\n").map((line) => new Paragraph({
      alignment: (o.center || []).includes(i) || head ? AlignmentType.CENTER : AlignmentType.LEFT,
      children: runs(line, { b: head, size: o.size || 14 }) })),
  });
  return [
    new Paragraph({ keepNext: true, spacing: { before: 120, after: 60 },
      children: [r(`ตารางที่ ${tabNo} `, { b: true, size: 14 }), ...runs(caption, { size: 14 })] }),
    new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: cw, rows: [
      new TableRow({ tableHeader: true, children: header.map((h, i) => cell(h, i, true)) }),
      ...rows.map((row) => new TableRow({ cantSplit: true, children: row.map((c, i) => cell(c, i, false)) })),
    ] }),
    new Paragraph({ children: [r("")], spacing: { after: 60 } }),
  ];
}
const link = (url, text) => new ExternalHyperlink({ link: url, children: [new TextRun({ text: text || url, font: F, size: BODY * 2, style: "Hyperlink" })] });

// ---------- content ----------
const members = [
  ["Kritarat Moonmanee", "6732001821"], ["Natdanai Hirunsirikul", "6732012721"], ["Puntawit Masun", "6732028821"], ["Piranat Wadlom", "6732031621"],
];
const center = (children, o = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: o.after ?? 0 }, children });

const cover = [
  new Paragraph({ spacing: { before: 1400 }, children: [] }),
  center([r("Flood Early-Warning Node", { size: 28, b: true })], { after: 60 }),
  center([r("ระบบแจ้งเตือนน้ำท่วมล่วงหน้าด้วย STM32 และ ESP32-S3 ผ่าน NETPIE", { size: 20 })], { after: 600 }),
  center([r("กลุ่ม [29] ปูนกินหมาก", { size: 20, b: true })], { after: 300 }),
  center([r("สมาชิกกลุ่ม", { size: 18, b: true })], { after: 120 }),
  ...members.map(([n, id]) => new Paragraph({ alignment: AlignmentType.LEFT, indent: { left: 2600 },
    tabStops: [{ type: TabStopType.LEFT, position: 3500 }],
    children: [r(n, { size: 18 }), r("\t", { size: 18 }), r(id, { size: 18 })] })),
  new Paragraph({ spacing: { before: 600 }, alignment: AlignmentType.CENTER, children: [r("เสนอ", { size: 18 })] }),
  center([r("อ.ดร.พิชญะ สิทธิอำมร", { size: 18 })], { after: 1400 }),
  center([r("รายงานนี้เป็นส่วนหนึ่งของวิชา 2110366 Embedded System Laboratory", { size: 18 })]),
  center([r("ภาคการศึกษาที่ 1 ปีการศึกษา 2569", { size: 18 })]),
  center([r("ภาควิชาวิศวกรรมคอมพิวเตอร์ คณะวิศวกรรมศาสตร์ จุฬาลงกรณ์มหาวิทยาลัย", { size: 18 })]),
];

const body = [
  // 1
  H1("1. บทนำ (Introduction)"),
  P("เวลาฝนตกหนัก น้ำท่วมในเมืองขึ้นเร็วมาก กว่าจะรู้ตัวน้ำก็เข้าบ้านแล้ว ถ้ารู้แค่ว่าตอนนี้น้ำสูงเท่าไรก็ยังเตรียมตัวไม่ทัน กลุ่มเราเลยทำ Flood Early-Warning Node ซึ่งเป็นอุปกรณ์ที่วัดระดับน้ำ ดูว่าน้ำขึ้นเร็วแค่ไหน แล้วประมาณว่าอีกกี่นาทีน้ำจะถึงระดับอันตราย จากนั้นเตือนด้วยเสียง buzzer และแสดงผลบน dashboard"),
  P("STM32 Nucleo-F411RE เป็นตัวอ่านเซนเซอร์และคำนวณทั้งหมด ส่วน ESP32-S3 มีหน้าที่ส่งข้อมูลขึ้น NETPIE ผ่าน WiFi และรับคำสั่งจาก dashboard ส่งกลับมาให้ STM32 ถ้า WiFi หรือ NETPIE ใช้ไม่ได้ STM32 ก็ยังเตือนด้วยเสียงได้ตามปกติ"),
  H2("1.1 วัตถุประสงค์"),
  num("วัดระดับน้ำด้วย HC-SR04 โดยไม่ต้องสัมผัสน้ำ และใช้ water level sensor เช็คว่ามีน้ำที่พื้นจริง"),
  num("ให้ STM32 กรองค่าจากเซนเซอร์ คำนวณอัตราน้ำขึ้นและเวลาที่เหลือก่อนน้ำถึงระดับอันตราย (ETA) แล้วแบ่งสถานะเป็น NORMAL, WATCH และ ALERT"),
  num("ส่งข้อมูลขึ้น NETPIE ผ่าน ESP32-S3 ให้ดูค่าบน dashboard และสั่งงานบอร์ดจากระยะไกลได้"),
  H2("1.2 ข้อกำหนดของวิชาและสิ่งที่โครงงานทำ"),
  ...table("ข้อกำหนดของ Final Project และสิ่งที่โครงงานนี้ทำ",
    ["ข้อกำหนด", "สิ่งที่โครงงานนี้ทำ"],
    [["สื่อสารและประมวลผลระหว่าง STM32 กับ NodeMCU", "STM32 ส่งข้อมูลเป็น JSON ให้ ESP32-S3 ทาง UART ทุก 500 ms และรับคำสั่งกลับได้ 6 แบบ การคำนวณทั้งหมดอยู่บน STM32"],
     ["ใช้ sensor/actuator 3 ชนิด", "HC-SR04 ultrasonic, water level sensor และ KY-012 active buzzer"],
     ["เชื่อมต่อ Internet และ Cloud", "ESP32-S3 ต่อ WiFi แล้วส่งข้อมูลขึ้น NETPIE ด้วย MQTT และมี dashboard ไว้ดูค่าและกดสั่งงาน"]],
    [4, 6]),

  // 2
  H1("2. ซอร์สโค้ด (Source Code)"),
  Plain("โค้ดทั้งหมดอยู่ใน GitHub (public repository):"),
  new Paragraph({ indent: { left: 720 }, spacing: { after: 120 }, children: [link(REPO)] }),
  ...table("โครงสร้าง repository", ["ส่วน", "โฟลเดอร์", "เครื่องมือที่ใช้"],
    [["โค้ด STM32", "`stm32/`", "STM32CubeIDE 2.2.0, STM32CubeMX 6.19, HAL"],
     ["โค้ด ESP32-S3", "`esp32/`", "PlatformIO (Arduino framework), PubSubClient, ArduinoJson 7"],
     ["ผังต่อสาย", "`docs/wiring.html`", "ผังต่อสายบน breadboard"]],
    [3, 3, 5]),

  // 3
  H1("3. อุปกรณ์ที่ใช้ (Instruments)"),
  ...table("อุปกรณ์และหน้าที่", ["อุปกรณ์", "ประเภท", "หน้าที่"],
    [["STM32 Nucleo-F411RE", "MCU", "อ่านเซนเซอร์ คำนวณ ตัดสินสถานะ และสั่ง buzzer"],
     ["ESP32-S3 DevKit (N16R8)", "MCU + WiFi", "รับข้อมูลจาก STM32 ทาง UART แล้วส่งขึ้น NETPIE"],
     ["HC-SR04", "Sensor 1", "วัดระยะจากเซนเซอร์ถึงผิวน้ำด้วยคลื่นอัลตราโซนิก"],
     ["Water level sensor", "Sensor 2", "เช็คว่ามีน้ำที่พื้นจริง (ให้ค่า analog)"],
     ["KY-012 active buzzer", "Actuator", "ส่งเสียงเตือนตามสถานะ"],
     ["Breadboard และสายจัมเปอร์", "-", "แบ่งไฟ 5 V, 3.3 V, GND และต่อสัญญาณ"]],
    [3.2, 1.8, 5]),

  // 4
  H1("4. ชิ้นงานจริง (Final Product)"),
  ...photoBox("ใส่รูปถ่ายชิ้นงานจริงจากด้านบน ให้เห็น Nucleo, ESP32-S3, breadboard และเซนเซอร์ทั้งหมด", "ชิ้นงานจริง", 6000),
  ...photoBox("ใส่รูปตอนติดตั้งเหนือภาชนะน้ำสำหรับเดโม", "การติดตั้งตอนเดโม", 4300),

  // 5
  H1("5. สถาปัตยกรรมระบบ (System Architecture)"),
  P("ระบบแบ่งเป็น 4 ส่วนตามรูปที่ 3 ข้อมูลจากเซนเซอร์เข้า STM32 ก่อน STM32 คำนวณและตัดสินสถานะเอง แล้วส่งผลให้ ESP32-S3 เพื่อส่งขึ้น NETPIE ส่วนคำสั่งจาก dashboard จะส่งกลับมาทางเดิม"),
  ...figure("architecture", "แผนภาพระบบ"),
  num("**Sensor และ actuator** HC-SR04 วัดระยะถึงผิวน้ำ water level sensor เช็คว่ามีน้ำที่พื้น และ buzzer ส่งเสียงตามสถานะ", "arch"),
  num("**STM32 Nucleo-F411RE** อ่านค่าเซนเซอร์ กรองค่า คำนวณระดับน้ำ อัตราน้ำขึ้น และ ETA แล้วตัดสินสถานะและสั่ง buzzer จากนั้นส่งข้อมูลให้ ESP32-S3", "arch"),
  num("**ESP32-S3** รับ JSON จาก STM32 ทาง UART แปลงหน่วยแล้วอัปเดตค่าใน device shadow ของ NETPIE ผ่าน MQTT และส่งคำสั่งจาก cloud ต่อให้ STM32", "arch"),
  num("**NETPIE และ Dashboard** เก็บค่าล่าสุดของอุปกรณ์ไว้ใน device shadow แสดงผลแบบ real-time และมีปุ่ม TEST, MUTE, UNMUTE, ZERO ไว้สั่งงาน", "arch"),
  P("เราให้ STM32 เป็นคนตัดสินใจเรื่องการเตือนเอง เพราะถ้าเน็ตหลุด เครื่องก็ยังเตือนได้ ส่วน ESP32-S3 จะลองต่อ WiFi ใหม่เองทุก 10 วินาที"),

  // 6
  H1("6. การต่อวงจร (Hardware Connection)"),
  P("ทุกอุปกรณ์ใช้ไฟจาก Nucleo ผ่านราง breadboard โดยราง 5 V ใช้กับ HC-SR04 ราง 3.3 V ใช้กับ water level sensor และ buzzer และใช้ GND ร่วมกันทั้งหมด ESP32-S3 ใช้ไฟจากสาย USB ของตัวเอง และต่อกับ Nucleo แค่ 3 เส้นคือ TX, RX และ GND"),
  ...figure("wiring", "ผังการต่อวงจร", 520),
  ...table("ขาของ STM32 ที่ใช้", ["สัญญาณ", "ขา STM32 (Nucleo)", "ต่อไปที่", "ตั้งค่าใน CubeMX"],
    [["US_TRIG", "PB10 (D6)", "HC-SR04 TRIG", "GPIO output"],
     ["US_ECHO", "PB4 (D5)", "HC-SR04 ECHO", "GPIO input"],
     ["WATER_ADC", "PA0 (A0)", "Water sensor S", "ADC1_IN0, 12 bit"],
     ["BUZZER", "PB5 (D4)", "KY-012 S", "GPIO output"],
     ["USART1_TX", "PA9 (D8)", "ESP32-S3 GPIO18 (RX)", "115200 8N1"],
     ["USART1_RX", "PA10 (D2)", "ESP32-S3 GPIO17 (TX)", "115200 8N1, interrupt"]],
    [2.2, 2.2, 3, 3], { center: [1] }),

  // 7
  H1("7. การพัฒนาฝั่ง STM32 (STM32 Development)"),
  P("เราสร้างโปรเจกต์ด้วย STM32CubeMX แล้วเขียนโค้ดต่อใน STM32CubeIDE โดยใช้ HAL ใน `main.c` เราเรียกแค่ `app_init()` ตอนเริ่ม และเรียก `app_loop()` ใน while loop ส่วนโค้ดที่เราเขียนเองแยกไว้ใน `app.c` ทั้งหมด เวลา generate code จาก CubeMX ใหม่จะได้ไม่โดนเขียนทับ ใน loop ไม่มี delay ยาว ๆ แต่ละงานจะเช็คเวลาจาก `HAL_GetTick()` แล้วทำเมื่อถึงรอบของมัน"),
  ...table("งานใน app_loop() และรอบการทำงาน", ["งาน", "รอบ", "รายละเอียด"],
    [["วัดระยะ HC-SR04", "ทุก 60 ms", "ส่ง TRIG 10 µs แล้วจับเวลาพัลส์ ECHO ด้วย TIM2 (นับ 1 MHz) ถ้าไม่มี ECHO ภายใน 30 ms ให้ทิ้งค่านั้น"],
     ["กรองค่า", "ทุกครั้งที่วัด", "median ของ 5 ค่าล่าสุด แล้วต่อด้วย EMA (α = 0.3)"],
     ["อ่าน water sensor", "ทุก 1 s", "อ่าน ADC1_IN0 (12 bit) 4 ครั้งแล้วหาค่าเฉลี่ย"],
     ["ประเมินสถานะ", "ทุก 1 s", "คำนวณระดับน้ำ อัตราน้ำขึ้น ETA แล้วเข้า state machine"],
     ["ส่ง telemetry", "ทุก 500 ms", "ส่ง JSON หนึ่งบรรทัดทาง USART1"],
     ["รับคำสั่ง", "เมื่อมีข้อมูลเข้า", "รับทีละไบต์ด้วย interrupt พอเจอ \\n ค่อยประมวลผล"],
     ["buzzer และ LD2", "ทุกรอบ loop", "เปิดปิดเสียงและไฟตามสถานะ"]],
    [2.2, 1.6, 6.2], { center: [1] }),
  H2("7.1 การกรองค่าและการคำนวณ"),
  P("ค่าจาก HC-SR04 มี noise บ้างเป็นบางครั้ง เช่น บางทีคลื่นสะท้อนผิดมุมแล้วได้ค่าที่เพี้ยนไปมาก เราเลยใช้ median 5 ค่าตัดค่าที่ผิดปกติออกก่อน แล้วใช้ EMA ให้ค่านิ่งขึ้น ขั้นตอนทั้งหมดอยู่ในรูปที่ 5"),
  ...figure("pipeline", "ขั้นตอนการประมวลผลบน STM32"),
  bullet("**ระยะทาง** d = t × 0.1715 mm โดย t คือเวลาพัลส์ ECHO หน่วย µs (ความเร็วเสียง 343 m/s และเสียงเดินทางไปกลับ)"),
  bullet("**ระดับน้ำ** lvl = H − d โดย H คือความสูงที่ติดเซนเซอร์ (ค่าเริ่มต้น 300 mm ตั้งใหม่ได้ด้วยคำสั่ง ZERO หรือ CFG)"),
  bullet("**อัตราน้ำขึ้น** เอาระดับน้ำตอนนี้ไปเทียบกับค่าเมื่อประมาณ 30 วินาทีก่อน ซึ่งเก็บไว้ใน ring buffer 30 ช่อง (ช่องละ 1 วินาที) ได้หน่วย mm/min"),
  bullet("**ETA** = (ระดับอันตราย − ระดับน้ำตอนนี้) ÷ อัตราน้ำขึ้น จะคำนวณเฉพาะตอนที่น้ำขึ้นเร็วกว่า 1 mm/min ถ้าน้ำไม่ขึ้นจะส่งค่า −1"),
  H2("7.2 State machine และเสียงเตือน"),
  P("สถานะมี 3 ระดับ ค่าเกณฑ์เริ่มต้นคือ ระดับเตือน 80 mm ระดับอันตราย 150 mm อัตราน้ำขึ้น 20 mm/min และถ้าค่า water sensor เกิน 1500 จะถือว่าเปียก ตอนน้ำขึ้นสถานะจะเปลี่ยนทันที แต่ตอนน้ำลดเราใส่ hysteresis ไว้ ไม่งั้นถ้าผิวน้ำกระเพื่อมอยู่ใกล้เกณฑ์ สถานะจะสลับไปมาและเสียงจะดังติด ๆ ดับ ๆ"),
  ...figure("states", "State machine ของระบบ"),
  ...table("การทำงานในแต่ละสถานะ", ["สถานะ", "เงื่อนไข (ค่าเริ่มต้น)", "Buzzer", "LD2"],
    [["NORMAL", "ไม่เข้าเงื่อนไขอื่น", "ไม่ดัง", "กะพริบสั้น ๆ ทุก 2 s"],
     ["WATCH", "ระดับ ≥ 8 cm หรือน้ำขึ้นเร็ว ≥ 2 cm/min หรือ sensor เปียก", "ดังสั้น 80 ms ทุก 2 s", "กะพริบ 1 Hz"],
     ["ALERT", "ระดับ ≥ 15 cm หรือ (เปียก และระดับ ≥ 8 cm)", "ดังสลับเงียบทุก 200 ms", "กะพริบ 5 Hz"]],
    [1.5, 4.5, 2.2, 2.2], { center: [0] }),
  P("คำสั่ง MUTE ใช้ปิดเสียงชั่วคราว แต่ถ้าสถานะแย่ลงหรือกลับไปเป็น NORMAL ระบบจะยกเลิก MUTE เอง จะได้ไม่เผลอปิดเสียงค้างไว้ตอนน้ำขึ้นรอบใหม่ ส่วนคำสั่ง TEST ให้ buzzer ดัง 1 วินาทีไว้เช็คว่าลำโพงยังใช้ได้"),

  // 8
  H1("8. การสื่อสารระหว่าง STM32 และ ESP32-S3"),
  P("สองบอร์ดคุยกันผ่าน UART 115200 bps 8N1 (USART1 ของ STM32 กับ UART1 ของ ESP32-S3) ส่งกันทีละบรรทัด ปิดท้ายด้วย \\n ตัวอย่างข้อมูลที่ STM32 ส่งทุก 500 ms:"),
  code('{"dist":2263,"lvl":0,"rate":0,"eta":-1,"wet":9,"st":0,"mute":0,"up":1762}'),
  ...table("ข้อมูลใน telemetry (STM32 → ESP32)", ["ฟิลด์", "ความหมาย", "หน่วย"],
    [["dist", "ระยะจากเซนเซอร์ถึงผิวน้ำ", "mm"], ["lvl", "ระดับน้ำ", "mm"], ["rate", "อัตราน้ำขึ้น", "mm/min"],
     ["eta", "เวลาก่อนถึงระดับอันตราย (−1 คือน้ำไม่ขึ้น)", "s"], ["wet", "ค่า ADC ของ water sensor", "0–4095"],
     ["st", "สถานะ 0 = NORMAL, 1 = WATCH, 2 = ALERT", "-"], ["mute", "ปิดเสียงอยู่หรือไม่", "0/1"], ["up", "เวลาที่ STM32 ทำงานมาแล้ว", "s"]],
    [1.5, 6, 2], { center: [0, 2] }),
  P("เราส่งทุกค่าเป็นจำนวนเต็ม เพราะถ้าใช้ printf กับ float บน STM32 ต้องเปิด option เพิ่มและใช้ memory เยอะขึ้น ESP32-S3 จะเป็นคนแปลงหน่วยเป็น cm ก่อนส่งขึ้น cloud"),
  ...table("คำสั่ง (ESP32 → STM32)", ["คำสั่ง", "ทำอะไร", "STM32 ตอบกลับ"],
    [["PING", "เช็คการเชื่อมต่อ", '{"ack":"PING"}'], ["MUTE / UNMUTE", "ปิด / เปิดเสียงเตือน", '{"ack":"MUTE"}'],
     ["TEST", "buzzer ดัง 1 วินาที", '{"ack":"TEST"}'], ["ZERO", "ใช้ระยะตอนนี้เป็นพื้นแห้ง (ตั้งศูนย์)", '{"ack":"ZERO",…}'],
     ["CFG h warn crit", "ตั้งความสูงที่ติดตั้งและเกณฑ์เตือน (cm)", '{"ack":"CFG",…}']],
    [2.5, 4.5, 3]),
  P("ฝั่ง STM32 รับข้อมูลด้วย `HAL_UART_Receive_IT` ทีละไบต์ เก็บลง buffer จนเจอ \\n แล้วตั้ง flag ไว้ ให้ main loop เป็นคนประมวลผลคำสั่ง interrupt จะได้สั้นและไม่ไปรบกวนการจับเวลา ECHO รูปที่ 7 แสดงลำดับตั้งแต่กดปุ่มบน dashboard จนค่าใหม่กลับมาโชว์"),
  ...figure("sequence", "ลำดับการส่งคำสั่ง TEST จาก dashboard ถึง STM32"),

  // 9
  H1("9. ESP32-S3 และ NETPIE (Cloud)"),
  P("โค้ด ESP32-S3 เขียนด้วย PlatformIO บน Arduino framework ใช้ PubSubClient สำหรับ MQTT และ ArduinoJson สำหรับอ่านและสร้าง JSON โค้ดอยู่ใน `esp32/src/main.cpp` ทำงานหลัก ๆ ดังนี้"),
  bullet("ต่อ WiFi ถ้าหลุดจะลองต่อใหม่ทุก 10 วินาที"),
  bullet("ต่อ MQTT ไปที่ `mqtt.netpie.io:1883` ด้วย Client ID, Token และ Secret ของ device โดยเก็บไว้ในไฟล์ `secrets.h` ที่ไม่ได้ขึ้น git"),
  bullet("อ่าน JSON จาก STM32 แล้ว publish ไปที่ `@shadow/data/update` ทุก 2 วินาที และส่งทันทีถ้าสถานะเปลี่ยน พร้อมส่งข้อความสรุปไปที่ `@msg/alert`"),
  bullet("subscribe `@msg/#` เพื่อรับคำสั่งจาก dashboard หรือ REST API แล้วส่งต่อให้ STM32 เฉพาะคำสั่งที่อยู่ในรายการ และเก็บคำสั่งล่าสุดไว้ใน `last_cmd`"),
  bullet("ถ้าไม่ได้ข้อมูลจาก STM32 เกิน 3 วินาที จะตั้ง `stm32_online` เป็น false ให้ dashboard รู้ว่าบอร์ดหลุด"),
  ...table("ข้อมูลใน device shadow บน NETPIE", ["ฟิลด์", "ตัวอย่างค่า", "ความหมาย"],
    [["stm32_online", "true", "ESP32 ยังได้ข้อมูลจาก STM32 อยู่"], ["state, state_text", "0, NORMAL", "สถานะตอนนี้"],
     ["distance_cm, level_cm", "226.3, 0.0", "ระยะถึงผิวน้ำ และระดับน้ำ"], ["rate_cm_min, eta_min", "0.0, −1", "อัตราน้ำขึ้น และเวลาก่อนถึงระดับอันตราย"],
     ["wet_raw", "9", "ค่า ADC ของ water sensor"], ["muted, last_cmd", "0, TEST", "ปิดเสียงอยู่ไหม และคำสั่งล่าสุด"],
     ["stm32_uptime_s", "1762", "เวลาที่ STM32 ทำงานมาแล้ว"]],
    [3, 2.2, 4.8]),
  H2("9.1 Dashboard"),
  P("Dashboard ชื่อ “Flood Early Warning” ทำด้วย NETPIE Dashboard ดึงค่าจาก shadow ของ device มาแสดง และส่งคำสั่งด้วย `publishMsg(\"cmd\", ...)` แบ่งเป็น 4 ส่วนตามตารางที่ 10"),
  ...table("ส่วนต่าง ๆ บน dashboard", ["ส่วน", "Widget"],
    [["สถานะระบบ", "ข้อความสถานะ NORMAL / WATCH / ALERT, ไฟบอกว่า STM32 online, ไฟบอกว่าปิดเสียงอยู่"],
     ["ระดับน้ำ", "gauge 0–30 cm แบ่งสีเขียว ส้ม แดง และระยะถึงผิวน้ำพร้อม sparkline"],
     ["แนวโน้ม", "อัตราน้ำขึ้น, ETA, ค่า water sensor"],
     ["ควบคุมระยะไกล", "ปุ่ม TEST, MUTE, UNMUTE, ZERO และเวลาที่ STM32 ทำงานมาแล้ว"]],
    [2.5, 7.5]),
  ...photoBox("ใส่ภาพหน้าจอ dashboard ตอนสถานะ NORMAL", "Dashboard บน NETPIE ตอนสถานะ NORMAL", 4300),
  ...photoBox("ใส่ภาพหน้าจอ dashboard ตอนสถานะ ALERT", "Dashboard บน NETPIE ตอนสถานะ ALERT", 4300),

  // 10
  H1("10. ผลการทดสอบ"),
  P("เราทดสอบทีละส่วนบนบอร์ดจริงช่วงวันที่ 5–6 ธันวาคม 2569 ผลอยู่ในตารางที่ 11 [[เติมผลแถวที่ยังไม่ได้ทดสอบ หลังลองกับน้ำจริง]]"),
  ...table("ผลการทดสอบ", ["การทดสอบ", "วิธีทดสอบ", "ผลที่ได้", "สรุป"],
    [["การเชื่อมต่อ UART", "ส่ง PING จาก ESP32", "STM32 ตอบ ack กลับมา และ telemetry เข้ามา 2 บรรทัดต่อวินาที", "ผ่าน"],
     ["HC-SR04", "วัดเพดาน แล้วเอามือบังใกล้ ๆ", "วัดเพดานได้ประมาณ 227 cm ค่านิ่ง พอเอามือบังใกล้ ๆ ขึ้น ALERT", "ผ่าน"],
     ["Water sensor ตอนแห้ง", "อ่านค่าตอนเซนเซอร์แห้ง", "ค่า ADC 8–10 สถานะ NORMAL", "ผ่าน"],
     ["Water sensor ตอนเปียก", "จุ่มปลายเซนเซอร์ลงน้ำ", "[[ค่า ADC ที่อ่านได้]]", "[[ผล]]"],
     ["สั่ง buzzer จาก cloud", "ส่ง TEST ผ่าน NETPIE", "ขา PB5 เป็น HIGH 1 วินาที และมีเสียงดัง", "ผ่าน"],
     ["ปุ่มบน dashboard", "กด MUTE และ UNMUTE", "ESP32 ได้รับคำสั่งที่ @msg/cmd และ last_cmd เปลี่ยนตาม", "ผ่าน"],
     ["STM32 หลุด", "ถอดสาย UART", "stm32_online เป็น false ภายใน 3 วินาที", "ผ่าน"],
     ["WiFi หลุดแล้วกลับมา", "ปิด WiFi แล้วเปิดใหม่", "ESP32 กลับมา online บน NETPIE เอง", "ผ่าน"],
     ["อัตราน้ำขึ้นและ ETA", "ค่อย ๆ เทน้ำลงภาชนะ", "[[ค่า rate และ ETA ที่อ่านได้ และขึ้น ALERT ตอนไหน]]", "[[ผล]]"]],
    [2.3, 2.6, 4, 1.1], { center: [3] }),

  // 11
  H1("11. ปัญหาที่พบและวิธีแก้ไข"),
  ...table("ปัญหาที่เจอระหว่างทำ", ["ปัญหา", "สาเหตุ", "วิธีแก้"],
    [["Buzzer ไม่ดัง และ water sensor อ่านค่ามั่ว (2300–4094)", "น้ำหกใส่ breadboard ทำให้ราง GND ฝั่งล่างซ้ายเสีย", "อ่านค่าขา PB5 ผ่าน SWD ดูก่อนว่าโค้ดสั่งถูก แล้วย้ายสาย GND ไปรางที่ยังใช้ได้"],
     ["ESP32 ไม่ขึ้น NETPIE หลังย้ายสาย USB", "บอร์ดค้างหลังเสียบพอร์ตใหม่", "กดปุ่ม RST แล้วกลับมาใช้ได้ปกติ"],
     ["กดปุ่มบน dashboard แล้วคำสั่งไม่ไป", "การเชื่อมต่อ MQTT ของหน้า dashboard หลุด", "รีโหลดหน้า dashboard และเพิ่ม last_cmd ใน shadow ไว้เช็คว่าคำสั่งถึงบอร์ดจริง"],
     ["Build โค้ด ESP32 ไม่ผ่าน (WinError 206)", "path ของโปรเจกต์ยาวเกินที่ Windows รับได้", "ตั้ง PLATFORMIO_WORKSPACE_DIR ไปที่ path สั้น ๆ"],
     ["โค้ดเรียก USART2 และ LD2 ที่ CubeMX ไม่ได้สร้างให้", "ตอนสร้างโปรเจกต์ไม่ได้เลือก default peripherals", "เปลี่ยน debug UART เป็น option และตั้งค่าขา LD2 เองใน app_init()"]],
    [3, 3, 4]),

  // 12
  H1("12. สรุปและแนวทางพัฒนาต่อ"),
  P("ระบบทำงานได้ครบตามข้อกำหนดทั้ง 3 ข้อ คือ STM32 ประมวลผลและคุยกับ ESP32-S3 ผ่าน UART ใช้ sensor และ actuator 3 ชนิด และส่งข้อมูลขึ้น NETPIE พร้อมรับคำสั่งกลับจาก dashboard ได้ จุดที่เราคิดว่าดีคือเตือนล่วงหน้าได้ด้วย ETA เตือนได้แม้เน็ตหลุด และ dashboard รู้ได้ทันทีถ้าบอร์ดหลุดการเชื่อมต่อ"),
  Plain("ถ้าจะพัฒนาต่อ", { b: true }),
  bullet("ส่งแจ้งเตือนเข้ามือถือ (เช่น Telegram) ตอนสถานะเปลี่ยน"),
  bullet("เก็บประวัติระดับน้ำ แล้วทำกราฟย้อนหลัง"),
  bullet("ใส่กล่องกันน้ำและแบตสำรอง จะได้เอาไปติดตั้งจริงได้"),
  bullet("ชดเชยความเร็วเสียงตามอุณหภูมิ ให้ HC-SR04 วัดแม่นขึ้น"),

  // 13
  H1("13. บทบาทและหน้าที่ของสมาชิก (Role and Responsibility)", true),
  P("แต่ละคนเขียนอธิบายบทบาทและงานที่ตัวเองรับผิดชอบอย่างน้อย 1 หน้า ตามข้อกำหนดของวิชา โดยแบ่งบทบาทตามตัวอย่างในเอกสาร Final Project"),
  ...table("การแบ่งบทบาท", ["บทบาท", "งานในโครงงานนี้", "ผู้รับผิดชอบ"],
    [["System Architecture", "ออกแบบระบบ, UART protocol, ผังต่อสาย, รวมระบบ", "[[ชื่อ]]"],
     ["Embedded Development (STM32)", "CubeMX, อ่านเซนเซอร์, filter, rate/ETA, state machine, buzzer", "[[ชื่อ]]"],
     ["Embedded Development (ESP32 + Cloud)", "WiFi, MQTT, NETPIE device และ shadow, คำสั่งจาก cloud", "[[ชื่อ]]"],
     ["UI/UX และ Team Management", "NETPIE dashboard, วางแผนงาน, ส่ง progress, เตรียมเดโม", "[[ชื่อ]]"]],
    [3, 5, 2]),
];

function memberPage(name, first) {
  return [
    new Paragraph({ heading: HeadingLevel.HEADING_2, pageBreakBefore: true,
      children: [r(`13.${members.findIndex((m) => m[0] === name) + 1} ${name}`, { size: 18, b: true }), r("   "), r(members.find((m) => m[0] === name)[1], { size: 18, b: true })] }),
    Plain("**บทบาท (Role):** [[บทบาทหลัก]]"),
    Plain("**ความรับผิดชอบ (Responsibility):**"),
    bullet("[[งานที่รับผิดชอบ 1]]"), bullet("[[งานที่รับผิดชอบ 2]]"), bullet("[[งานที่รับผิดชอบ 3]]"),
    Plain("**รายละเอียดงานที่ทำ**", { keepNext: true }),
    P("[[อธิบายสิ่งที่ทำจริงในโครงงาน ทำอย่างไร ใช้เครื่องมืออะไร อ้างถึงรูปหรือส่วนของโค้ดที่เกี่ยวข้อง ส่วนนี้ควรยาวพอให้ทั้งหน้าครบ 1 หน้า]]"),
    Plain("**ปัญหาที่พบและวิธีแก้**", { keepNext: true }),
    P("[[ปัญหาที่เจอในส่วนของตัวเองและแก้อย่างไร]]"),
    Plain("**สิ่งที่ได้เรียนรู้**", { keepNext: true }),
    P("[[สิ่งที่ได้เรียนรู้จากโครงงาน]]"),
  ];
}
members.forEach(([n], i) => body.push(...memberPage(n, i === 0)));

// ---------- document ----------
const doc = new Document({
  creator: "[29] ปูนกินหมาก",
  title: "Flood Early-Warning Node - Final Project Report",
  styles: {
    default: { document: { run: { font: F, size: BODY * 2, language: LANG } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: F, size: 40, bold: true }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: F, size: 36, bold: true }, paragraph: { spacing: { before: 180, after: 80 }, keepNext: true, outlineLevel: 1 } },
    ],
    characterStyles: [{ id: "Hyperlink", name: "Hyperlink", run: { color: "0563C1", underline: {} } }],
  },
  numbering: { config: [
    { reference: "bullets", levels: [
      { level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
      { level: 1, format: LevelFormat.BULLET, text: "◦", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1440, hanging: 360 } } } }] },
    { reference: "nums", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
    { reference: "arch", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
  ] },
  sections: [
    { properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
      children: cover },
    { properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 }, pageNumbers: { start: 1 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: F, size: 28 })] })] }) },
      children: body },
  ],
});

const out = process.argv[2] || path.join(__dirname, "report.docx");
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(out, buf); console.log("wrote", out); });
