# E2E tests (Playwright)

ชุดทดสอบ end-to-end ของ UI รันกับ stack บนเครื่องเท่านั้น: `ng serve` (4201), API (8082) และ Firebase emulators (auth 9098, firestore 8083) ทุก host ถูกล็อกให้เป็น loopback ใน `fixtures/env.ts` ถ้าชี้ไปที่อื่น suite จะหยุดทันที จึงไม่มีทางเขียนข้อมูลลง production

## รันอย่างไร

1. เปิด stack บนเครื่อง: emulator (`firebase emulators:start --project burapa-ed6dd --only auth,firestore`), API (profile `local` พร้อมตัวแปร `FIREBASE_AUTH_EMULATOR_HOST`, `FIRESTORE_EMULATOR_HOST`, `SERVER_PORT=8082`) และ `npx ng serve --host 127.0.0.1 --port 4201`
2. ติดตั้งครั้งแรก:

```powershell
cd e2e
npm ci
npx playwright install chromium   # ข้ามได้ถ้ามี Chromium ของ Playwright 1.64.1 (revision 1248) อยู่แล้ว
```

3. รัน:

```powershell
npx playwright test                 # ทั้งหมด
npx playwright test specs/20-       # เฉพาะกลุ่ม
npx playwright show-report          # ดูรายงาน HTML
```

ถ้า emulator ว่าง `global-setup.ts` จะรัน `fixtures/seed.mjs` ให้เอง (ข้อมูลสมมติ: สมาชิก 36 คน, ดอกไม้ 300 ชนิด, 6 รอบ, บัญชี `simadmin` และ `sim.member1`, `sim.member2`)

## โครงสร้าง

| ไฟล์ | ครอบคลุม |
|---|---|
| `specs/00-smoke.spec.ts` | เข้าสู่ระบบได้ทั้งสมาชิกและแอดมิน |
| `specs/10-*.spec.ts` | หน้าเข้าสู่ระบบ, shell (เมนู, theme, ออกจากระบบ), session (สิทธิ์เปลี่ยน, 401/403) |
| `specs/20-*.spec.ts` | คลังดอกไม้ของสมาชิก (เลือก, บันทึก, conflict 409, บันทึกไม่แน่ใจ + ส่งซ้ำ), ดอกไม้ในกิลด์ |
| `specs/30-*.spec.ts` | คะแนนลีกกิลด์ (ADMIN): กรอกคะแนน, เกณฑ์ผ่าน, ยอดบริจาค, แก้วันที่รอบ |
| `specs/40-*.spec.ts` | หน้าแอดมิน: สมาชิก, บัญชี, สิทธิ์, การยืนยันบัญชีตัวเอง |

## ข้อตกลง

- รันทีละไฟล์ต่อเนื่อง (1 worker) เพราะทุก spec ใช้ฐานข้อมูล emulator เดียวกัน
- spec ที่แก้ข้อมูลต้องสร้างข้อมูลของตัวเองด้วย `unique(prefix)` และห้ามแก้บัญชี seed (`simadmin`, `sim.member1`, `sim.member2`)
- ข้อมูลสะสมทุกครั้งที่รัน (รอบใหม่, สมาชิกใหม่) จึงห้าม assert จำนวนรวมทั้งระบบ เริ่มใหม่จากศูนย์ได้ด้วยการปิดแล้วเปิด emulator
- `page.route` ใช้เฉพาะสถานะที่สร้างจริงไม่ได้ (5xx, response หาย, network ล่ม)
- `test.fail()` หมายถึงบั๊กของแอปที่ยืนยันแล้วและยังไม่แก้ เมื่อแก้แอปแล้วต้องเอา `test.fail()` ออก
