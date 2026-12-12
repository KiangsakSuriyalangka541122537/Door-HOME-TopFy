// บีคอนทดสอบ: ส่งชื่อ GATE-xxx ทาง BLE ทุก 0.25 วินาที ให้ตัวคุมประตูวัดระยะได้
// ⚠️ รุ่นทดสอบเท่านั้น — ยังไม่มีรหัสหมุนเวียน (HMAC) ใครก็ปลอมชื่อนี้ได้ ห้ามใช้สั่งเปิดประตูจริง
#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEAdvertising.h>
#ifndef BEACON_NAME
#define BEACON_NAME "GATE-TEST"
#endif
const int PIN_LED = 8;  // ไฟบนบอร์ด SuperMini (ติดเมื่อขาเป็น LOW)

void setup() {
  pinMode(PIN_LED, OUTPUT);
  Serial.begin(115200);
  BLEDevice::init(BEACON_NAME);
  BLEDevice::setPower(ESP_PWR_LVL_P9);  // แรงสุด ทะลุตัวถังรถได้ดีขึ้น
  BLEAdvertising *adv = BLEDevice::getAdvertising();
  BLEAdvertisementData d;
  d.setFlags(0x06);
  d.setName(BEACON_NAME);
  adv->setAdvertisementData(d);
  adv->setMinInterval(400);  // 400 × 0.625 ms = 250 ms
  adv->setMaxInterval(400);
  adv->start();
}

void loop() {
  digitalWrite(PIN_LED, (millis() % 2000) < 60 ? LOW : HIGH);  // กะพริบสั้น ๆ ทุก 2 วิ = กำลังส่งสัญญาณ
  static uint32_t t = 0;
  if (millis() - t > 5000) { t = millis(); Serial.printf("บีคอน %s กำลังส่งสัญญาณ\n", BEACON_NAME); }
  delay(20);
}
