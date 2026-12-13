// โค้ดทดสอบบนโต๊ะ ESP32 ตัวคุมประตู — ยังไม่ต่อไฟบ้าน ยังไม่ต่อบอร์ดมอเตอร์
// พิมพ์คำสั่งในหน้าต่าง Serial Monitor (115200) แล้วกด Enter:
//   h = ช่วยเหลือ   i = ข้อมูลบอร์ด
//   1 = กดรีเลย์ OPEN (GPIO25)   2 = กดรีเลย์ CLOSE (GPIO26)   3 = STEP (GPIO27)
//   s = อ่านเซนเซอร์แม่เหล็กตอนนี้
//   b = สแกน BLE 5 วินาที (ดูรายชื่อสัญญาณรอบตัว)
//   w = ติดตามบีคอนของบ้าน (ชื่อขึ้นต้น GATE-) บอกแรงสัญญาณ + ระยะโดยประมาณ  · พิมพ์ w อีกครั้งเพื่อหยุด
// ขาและค่าทุกตัวตรงกับแบบจำลองในหน้าเว็บ (config.js) — แก้ที่หนึ่งต้องแก้อีกที่
#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEScan.h>
#include <BLEAdvertisedDevice.h>

// ---------- ขา ----------
const int PIN_OPEN = 25;      // รีเลย์ IN1 → ขั้ว OPEN ของบอร์ด BSM
const int PIN_CLOSE = 26;     // รีเลย์ IN2 → ขั้ว CLOSE
const int PIN_STEP = 27;      // ใช้เมื่อบอร์ดมีแค่ขั้ว STEP
const int PIN_CLOSED = 32;    // เซนเซอร์แม่เหล็ก "ปิดสนิท" อีกขาลง GND
const int PIN_OPENED = 33;    // เซนเซอร์แม่เหล็ก "เปิดสุด" อีกขาลง GND
const int PIN_LED = 2;        // ไฟบนบอร์ด DevKit (กะพริบ = โค้ดทำงานอยู่)

// ---------- ค่าตั้ง (ตรงกับ config.js) ----------
const bool RELAY_ACTIVE_HIGH = true;   // จัมเปอร์บนโมดูลรีเลย์ตั้งที่ H
const uint32_t RELAY_PULSE_MS = 500;
const float TX_1M = -70.0f;            // แรงสัญญาณที่ 1 เมตร (วัดจริงที่โล่ง 13 ธ.ค. 2569)
const float PATH_N = 1.75f;            // ค่าการลดทอนสัญญาณ (วัดจริงที่โล่ง)
const float OPEN_R_M = 20.0f;          // วงสั่งเปิด
const char *BEACON_PREFIX = "GATE-";

const int RELAY_ON = RELAY_ACTIVE_HIGH ? HIGH : LOW;
const int RELAY_OFF = RELAY_ACTIVE_HIGH ? LOW : HIGH;

BLEScan *scan = nullptr;
bool watching = false;
float rssiAvg = NAN;
uint32_t lastSeen = 0, lastPrint = 0;
int lastClosed = -1, lastOpened = -1;

float distM(float rssi) { return powf(10.0f, (TX_1M - rssi) / (10.0f * PATH_N)); }

void help() {
  Serial.println(F("\n=== ทดสอบบอร์ดประตู ==="));
  Serial.println(F(" 1 รีเลย์ OPEN (GPIO25)   2 รีเลย์ CLOSE (GPIO26)   3 STEP (GPIO27)"));
  Serial.println(F(" s อ่านเซนเซอร์แม่เหล็ก    b สแกน BLE 5 วิ   w ติดตามบีคอน GATE-"));
  Serial.println(F(" i ข้อมูลบอร์ด             h เมนูนี้"));
}

void info() {
  Serial.printf("ชิป %s rev %d · %d คอร์ · %d MHz\n", ESP.getChipModel(), ESP.getChipRevision(), ESP.getChipCores(), ESP.getCpuFreqMHz());
  Serial.printf("แฟลช %u MB · RAM ว่าง %u KB · MAC %s\n", ESP.getFlashChipSize() / 1048576, ESP.getFreeHeap() / 1024, BLEDevice::getAddress().toString().c_str());
}

void pulse(int pin, const char *name) {
  Serial.printf("→ กดรีเลย์ %s (GPIO%d) %u ms … ", name, pin, RELAY_PULSE_MS);
  digitalWrite(pin, RELAY_ON);
  delay(RELAY_PULSE_MS);
  digitalWrite(pin, RELAY_OFF);
  Serial.println(F("ปล่อยแล้ว (ต้องได้ยินคลิก 2 ครั้ง และไฟบนโมดูลติดแล้วดับ)"));
}

void readSensors(bool force) {
  int c = digitalRead(PIN_CLOSED) == LOW;  // แม่เหล็กอยู่ใกล้ = หน้าสัมผัสต่อลง GND = LOW
  int o = digitalRead(PIN_OPENED) == LOW;
  if (force || c != lastClosed || o != lastOpened) {
    Serial.printf("เซนเซอร์: ปิดสนิท(GPIO32)=%s · เปิดสุด(GPIO33)=%s", c ? "มีแม่เหล็ก" : "ว่าง", o ? "มีแม่เหล็ก" : "ว่าง");
    if (c && o) Serial.print(F("  ⚠️ ติดพร้อมกันสองตัว = สายผิดหรือชอร์ต"));
    Serial.println();
    lastClosed = c; lastOpened = o;
  }
}

void scanAll() {
  Serial.println(F("สแกน BLE 5 วินาที…"));
  BLEScanResults r = scan->start(5, false);
  Serial.printf("เจอ %d เครื่อง\n", r.getCount());
  for (int i = 0; i < r.getCount(); i++) {
    BLEAdvertisedDevice d = r.getDevice(i);
    Serial.printf("  %4d dBm ≈%5.1f ม.  %s  %s\n", d.getRSSI(), distM(d.getRSSI()), d.getAddress().toString().c_str(),
                  d.haveName() ? d.getName().c_str() : "(ไม่มีชื่อ)");
  }
  scan->clearResults();
}

class WatchCb : public BLEAdvertisedDeviceCallbacks {
  void onResult(BLEAdvertisedDevice d) override {
    if (!d.haveName() || d.getName().rfind(BEACON_PREFIX, 0) != 0) return;
    float r = d.getRSSI();
    rssiAvg = isnan(rssiAvg) ? r : rssiAvg * 0.8f + r * 0.2f;  // ทำให้นิ่งขึ้นแบบเดียวกับระบบจำลอง
    lastSeen = millis();
  }
};

void setup() {
  // ตั้งระดับขารีเลย์เป็น "ไม่ทำงาน" ก่อนเปลี่ยนเป็นขาออก → ตอนบูตรีเลย์ไม่ดีดเอง
  for (int p : {PIN_OPEN, PIN_CLOSE, PIN_STEP}) { digitalWrite(p, RELAY_OFF); pinMode(p, OUTPUT); }
  pinMode(PIN_CLOSED, INPUT_PULLUP);
  pinMode(PIN_OPENED, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);
  Serial.begin(115200);
  delay(300);
  BLEDevice::init("");
  scan = BLEDevice::getScan();
  scan->setActiveScan(true);
  scan->setInterval(100);
  scan->setWindow(99);
  Serial.println(F("\n✅ ESP32 ทำงานแล้ว — บอร์ดและสาย USB ใช้ได้"));
  info();
  help();
  readSensors(true);
}

void loop() {
  digitalWrite(PIN_LED, (millis() / 500) % 2);
  readSensors(false);

  if (Serial.available()) {
    char c = Serial.read();
    switch (c) {
      case '1': pulse(PIN_OPEN, "OPEN"); break;
      case '2': pulse(PIN_CLOSE, "CLOSE"); break;
      case '3': pulse(PIN_STEP, "STEP"); break;
      case 's': readSensors(true); break;
      case 'i': info(); break;
      case 'h': help(); break;
      case 'b': watching = false; scan->stop(); scanAll(); break;
      case 'w':
        watching = !watching;
        if (watching) {
          rssiAvg = NAN; lastSeen = 0;
          scan->setAdvertisedDeviceCallbacks(new WatchCb(), true);
          scan->start(0, nullptr, false);  // สแกนต่อเนื่องเบื้องหลัง
          Serial.printf("ติดตามบีคอนชื่อ %s… (วงสั่งเปิด %.0f ม.) พิมพ์ w เพื่อหยุด\n", BEACON_PREFIX, OPEN_R_M);
        } else { scan->stop(); scan->setAdvertisedDeviceCallbacks(nullptr); Serial.println(F("หยุดติดตาม")); }
        break;
    }
  }

  if (watching && millis() - lastPrint > 1000) {
    lastPrint = millis();
    if (!lastSeen || millis() - lastSeen > 5000) Serial.println(F("  ไม่ได้ยินบีคอน (เกิน 5 วิ)"));
    else {
      float d = distM(rssiAvg);
      Serial.printf("  บีคอน %.0f dBm ≈ %.1f ม. %s\n", rssiAvg, d, d <= OPEN_R_M ? "← อยู่ในวงสั่งเปิด" : "");
    }
  }
}
