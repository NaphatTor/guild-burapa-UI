# Guild Seed Finder v4 — Angular structure

เวอร์ชันนี้ย้ายจาก Prototype HTML ไฟล์เดียวมาเป็นโครง Angular แบบแยกหน้าที่ เพื่อให้โค้ดอ่านและต่อยอดง่าย โดย **ไม่ได้คัดลอก source, asset, ชื่อ component หรือ style จากระบบบริษัท**

## โครงหลัก

- `core/` — app shell / navigation ที่ใช้ทั้งระบบ
- `shared/` — model และ module กลาง
- `modules/seed-inventory/` — feature ของคลังเมล็ดพันธุ์
  - `pages/member-seeds/` — สมาชิกแก้รายการเมล็ดของตัวเอง
  - `pages/guild-overview/` — หัวหน้า/รองกิลค้นหาผู้ถือเมล็ด
  - `services/seed-inventory.service.ts` — business logic และ persistence
  - `data/` — รายชื่อดอกไม้ตั้งต้น + รายชื่อสมาชิกใน `member.ts`
- Routing แยก feature module และ lazy load จาก root

## ตอนนี้ข้อมูลเก็บที่ไหน

ยังใช้ `localStorage` เพื่อพัฒนาหน้าจอและ flow ก่อน ดังนั้นยังไม่แชร์ข้ามเครื่อง/สมาชิก

จุดสำคัญคือ component ไม่คุยกับ `localStorage` โดยตรงแล้ว ทุกอย่างผ่าน `SeedInventoryService` ทำให้ภายหลังเปลี่ยนเป็น Google Apps Script, Firestore หรือ REST API ได้โดยไม่ต้องรื้อหน้า UI ทั้งหมด

## รันบนเครื่อง

ใช้ Node ที่รองรับ Angular 21 จากนั้น:

```bash
npm install
npm start
```

เปิด `http://localhost:4200`

## Build

```bash
npm run build
```

ไฟล์ production จะอยู่ใต้ `dist/guild-seed-finder/`

## ขั้นถัดไปที่แนะนำ

1. ทำ Member identity ให้สมาชิกแก้ได้เฉพาะข้อมูลตัวเอง
2. เปลี่ยน persistence จาก localStorage เป็น shared backend
3. เพิ่มหน้า Leader จัด Active / Inactive member
4. เติม master flower ให้ครบจากหน้าคลังที่เหลือ
5. ค่อยเพิ่มรูปดอกไม้ภายหลัง
