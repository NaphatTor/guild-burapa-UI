# Guild Seed Finder — Firebase + Spring Boot Implementation Specification

สถานะ: ข้อกำหนดฉบับพร้อมพัฒนา (implementation-ready)  
เป้าหมาย: ให้ Codex รับ source code Angular ปัจจุบัน แล้วสร้างระบบที่ใช้ Firebase เป็น Auth/Hosting/Database และใช้ Spring Boot เป็น Backend กลางตามรูปแบบบริษัท

## Repository ownership after the split

- UI: https://github.com/NaphatTor/guild-burapa-UI — Angular source/config/tests and Firebase Hosting.
- API: https://github.com/NaphatTor/guild-burapa-API — root `pom.xml`, Spring `src/`, Firestore rules/indexes and the sole Auth/Firestore Emulator configuration.
- This file in UI is authoritative. API links to it; the obsolete `docs/database-api-plan.md` is not included.
- Run UI commands at UI root and Maven/backend/emulator commands at API root. There is no filesystem dependency between the repositories.
- The original `guild` directory and its staged checkpoint are preserved; build outputs, caches, dependencies, credentials and emulator state were not copied.
- Local ports remain Angular 4201, API 8082, Firestore 8083, Auth 9098, Emulator UI 4001. Do not start a second Emulator Suite or touch 8080/4200.
- Current experimental UI/API URLs and starter migration are live; MEMBER acceptance and scoped synthetic cleanup are verified below. Two-device/redeploy persistence, full-production restore and actual release rollback remain pending.
## 1. สถาปัตยกรรมที่ล็อกไว้

```mermaid
flowchart LR
  A[Angular 22.2.3] --> D[Firebase Hosting]
  A -->|Firebase login| B[Firebase Authentication]
  A -->|ID Token + JSON| C[Spring Boot 4.1.2]
  C -->|Firebase Admin SDK| E[Cloud Firestore]
```

| ส่วน | เทคโนโลยี/เวอร์ชัน |
| --- | --- |
| Frontend | Angular 22.2.3 + Angular CLI 22.2.3 |
| Node | Node.js 24.22.1; npm ที่มากับ Node |
| Login | Firebase Authentication: Email/Password |
| Database | Cloud Firestore (production และ Firebase Emulator (local)) |
| Hosting | Firebase Hosting |
| Authorization | Firestore Security Rules + `users/{uid}.role` |
| Backend | Java 25 LTS + Spring Boot 4.1.2 + Maven |
| Data access | DAO + Firebase Admin SDK |
| API | Spring REST API `/api/v1` |
| Database access | Spring เป็นผู้เรียก Cloud Firestore; browser ห้ามอ่าน Firestore ตรง |
| Migration | Firebase Emulator/import-export และ backend migration utility |
| Images | ยังไม่ทำในรอบนี้ |

> Spring Boot เป็น backend หลักของ MVP ส่วน Firebase Cloud Functions ยังไม่ต้องใช้ เว้นแต่มี trigger/background job ที่ Spring ไม่เหมาะกับงานนั้น

### 1.1 สิ่งที่ห้ามสร้าง

- ห้ามสร้าง PostgreSQL, JdbcTemplate หรือ Flyway สำหรับระบบรอบนี้
- ใช้ Java 25 LTS + Spring Boot 4.1.2 + DAO เป็น backend หลัก (ผู้ใช้อนุมัติเปลี่ยนจาก Java 24 วันที่ 2026-10-27)
- ห้ามทำ JWT เอง; Firebase Auth ออก ID token และ Spring ตรวจ token ด้วย Firebase Admin SDK
- ห้ามให้ Angular อ่าน/เขียน Firestore โดยตรงใน production
- ห้ามใช้ localStorage เป็นฐานข้อมูลหลัก
- ห้ามเปิด Firestore rules แบบ `allow read, write: if true`

## 2. เป้าหมายและ scope

- สมาชิกประมาณ 30 คนใช้ข้อมูลร่วมกันจากทุกเครื่อง
- รองรับดอกไม้ประมาณ 334 ชนิด
- สมาชิก login แล้วแก้เมล็ดของตัวเอง
- ผู้ดูแลดูและแก้ข้อมูลสมาชิก/เมล็ดแทนได้
- ทุกคนที่ login แล้วดูภาพรวมดอกไม้และเจ้าของที่ active ได้
- เพิ่มชื่อดอกไม้ใหม่จากหน้าเว็บได้ โดยป้องกันชื่อ normalized ซ้ำ
- สมาชิกเปิด/ปิดได้โดยไม่ลบข้อมูลเก่า
- มี loading, saving, empty, error และ conflict state ชัดเจน
- deploy frontend และ persistence ด้วย Firebase

ไม่ทำในรอบนี้: social login, password reset แบบ custom, อัปโหลดรูป, offline editing, hard delete และ Firebase Cloud Functions

## 3. Setup ที่ Codex ต้องทำ

สร้าง/ปรับไฟล์:

```text
firebase.json
.firebaserc
firestore.rules
firestore.indexes.json
firebase/emulator-data/       # local only, ห้าม commit secret
src/environments/environment.ts
src/environments/environment.prod.ts
.nvmrc
```

เพิ่ม dependencies แบบ modular Firebase SDK:

```bash
npm install firebase
```

ถ้า repo ใช้ AngularFire อยู่แล้ว ให้คง AngularFire และใช้ API รูปแบบเดียวกันทั้งโปรเจกต์ ห้ามผสม SDK สองแบบโดยไม่มีเหตุผล

กำหนด `.nvmrc` และ `.node-version` เป็น:

```text
24.22.1
```

`package.json` ต้องมี:

```json
{
  "engines": {
    "node": ">=24.22.1 <25"
  }
}
```

Angular core, CLI, compiler-cli และแพ็กเกจ Angular หลักต้องเป็น `22.2.3` ทั้งชุด ใช้ `ng update` ทีละ major หาก source เดิมเก่ากว่า ห้ามกระโดดข้ามหลาย major และต้องสร้าง checkpoint ก่อน migration

## 4. Firebase project และ environment

ใช้ Firebase project แยกอย่างน้อย:

- `guild-seed-finder-dev` สำหรับ local/emulator หรือ dev data
- `guild-seed-finder-prod` สำหรับข้อมูลจริง

ห้ามใช้ project เดียวกันปนข้อมูลทดสอบกับข้อมูลจริง

ตัวแปรใน Angular environment:

```ts
export const environment = {
  production: false,
  firebase: {
    apiKey: '...',
    authDomain: '...',
    projectId: 'guild-seed-finder-dev',
    storageBucket: '...',
    messagingSenderId: '...',
    appId: '...'
  }
};
```

Firebase web config ไม่ถือเป็น secret แต่ห้าม commit service-account JSON, private key หรือ admin credential

เปิดใช้:

1. Authentication → Sign-in method → Email/Password
2. Firestore Database
3. Firebase Hosting
4. Firebase Emulator Suite: Auth + Firestore + Hosting สำหรับ local

ห้ามเปิด anonymous login และห้ามให้ผู้ใช้สมัครเองจาก public UI ใน MVP การสร้างบัญชีให้ผู้ดูแลทำผ่าน Spring Admin API ที่เรียก Firebase Admin SDK (หรือ Firebase Console เป็น fallback) แล้วจึงสร้าง/ผูก user document

### Username-only login policy

ผู้ใช้จะเห็นและกรอกเฉพาะ:

```text
username + password
```

แต่ Firebase Email/Password ต้องมี email อยู่เบื้องหลัง ระบบจึงสร้าง internal email แบบ deterministic จาก username เช่น:

```text
muffin → muffin@guild-seed-finder.firebaseapp.com
```

กติกา:

- ผู้ใช้ไม่ต้องกรอกและไม่ต้องเห็น internal email
- username หลัง trim ยาว 3–50 และใช้เฉพาะ `[A-Za-z0-9._-]`
- username ต้อง unique ใน `users` และต้อง map ไป internal email ได้เพียงหนึ่งค่า
- ไม่ต้อง verify internal email ใน MVP (`emailVerified` ไม่ถูกบังคับ)
- password ใช้ 6–20 ตัวอักษร เพราะ Firebase ไม่รับต่ำกว่า 6
- password reset ผ่าน email ใช้ไม่ได้ เพราะ internal email ไม่มี inbox; ADMIN reset password ผ่าน Spring Admin SDK แทน
- ห้ามให้ผู้ใช้เปลี่ยน username จนกว่าจะมี migration flow สำหรับเปลี่ยน internal email
- ห้ามให้ username มี `@`, slash หรือ whitespace เพราะใช้สร้าง internal email

## 5. Authentication และ roles

### 5.1 Firebase Auth

- ใช้ `signInWithEmailAndPassword`
- หน้าจอ login ใช้ `username + password`; Angular แปลง username เป็น internal email ด้วย helper เดียวกับ backend แล้วเรียก `signInWithEmailAndPassword`
- Firebase Auth เป็นผู้เก็บ password และออก ID token
- Angular ใช้ `onAuthStateChanged` หรือ `authState` เพื่อติดตาม session
- logout ใช้ `signOut`
- หลัง login ให้ Angular แนบ Firebase ID token เป็น `Authorization: Bearer <id-token>` ไปยัง Spring API
- ก่อนเรียก API ให้รอ `getIdToken()`/auth state พร้อม ห้ามส่ง request ด้วย token ว่าง
- ห้ามเก็บ password ใน Firestore
- ห้ามทำ login form ที่ส่ง password ไป API ของเราเอง

### 5.1.1 การสร้างบัญชี

1. ADMIN ส่ง `username`, `temporaryPassword`, `role` และ `memberId` ไปที่ `POST /api/v1/admin/accounts`
2. Spring normalize username และสร้าง internal email จาก helper เดียวกัน
3. Spring เรียก Firebase Admin SDK สร้าง Auth user ด้วย internal email/password
4. Spring ได้ Firebase UID
5. Spring สร้าง `users/{uid}` ใน Firestore โดยเก็บ username, internalEmail, role, memberId และ active
6. response คืน account summary แต่ไม่คืน password/internal email ให้ frontend แสดง
7. ผู้ใช้ login ด้วย username + temporary password; frontend แปลง username เป็น internal email ภายใน
8. ถ้าต้องบังคับเปลี่ยน password ให้ใช้ flag `mustChangePassword` ใน `users/{uid}` และให้ผู้ใช้เปลี่ยนผ่าน Firebase Auth หลัง login

request validation:

- `username` required, trim แล้ว 3–50 ตัวอักษรตาม pattern ที่กำหนด และต้องไม่ซ้ำใน users collection
- `temporaryPassword` ต้องยาว 6–20 ตัวอักษร เพราะ Firebase ไม่รับความยาวต่ำกว่า 6
- internal email ต้องสร้างจาก helper เดียวกันและต้องไม่ซ้ำใน Firebase Auth
- ไม่ต้องตรวจ `emailVerified=true` ตอนสร้างบัญชีใน MVP

ถ้าใช้ Firebase Console แทน API ให้ทำขั้นตอนเดียวกัน: สร้าง Auth user ก่อน แล้วสร้าง users document ด้วย UID เดียวกัน

### 5.2 `users/{uid}`

ตัวอย่าง document:

```json
{
  "uid": "firebase-auth-uid",
  "internalEmail": "muffin@guild-seed-finder.firebaseapp.com",
  "username": "muffin",
  "role": "MEMBER",
  "memberId": "member-muffin",
  "active": true,
  "createdAt": "serverTimestamp",
  "updatedAt": "serverTimestamp"
}
```

กติกา:

- document ID ต้องเป็น Firebase Auth UID เท่านั้น
- `role` มีเพียง `ADMIN` หรือ `MEMBER`
- `username` หลัง trim ยาว 3–50 ตัวอักษร และใช้เฉพาะ `[A-Za-z0-9._-]`
- MEMBER ต้องมี `memberId`
- user สร้าง/แก้ `role`, `memberId`, `active` ของตัวเองไม่ได้
- admin role ต้องตั้งผ่าน Firebase Console/เจ้าของระบบหรือเครื่องมือที่มีสิทธิ์เท่านั้น
- ถ้า `active=false` ห้ามอ่านข้อมูล guild และห้ามเขียนข้อมูล
- `username` ต้อง unique โดยใช้ deterministic document/index strategy ใน Spring ก่อนสร้าง user document

### 5.1.2 Password policy

Firebase Email/Password กำหนดความยาวขั้นต่ำ 6 ตัวอักษร ดังนั้นข้อกำหนดที่ทำได้จริงคือ **6–20 ตัวอักษร** ไม่ใช่ 2–20 หากตั้งขั้นต่ำ 2–5 Firebase จะปฏิเสธการสร้างหรือเปลี่ยน password เอง จึงให้ frontend และ Spring validation ใช้ `6 <= length <= 20` ให้ตรงกับ Firebase

### 5.3 สิทธิ์

| การทำงาน | MEMBER | ADMIN |
| --- | --- | --- |
| อ่านสมาชิก active | ได้ | ได้ |
| อ่าน flowers active | ได้ | ได้ |
| อ่าน overview | ได้ | ได้ |
| แก้ seeds ตัวเอง | ได้ | ได้ |
| แก้ seeds คนอื่น | ไม่ได้ | ได้ |
| เพิ่ม flower | ได้ | ได้ |
| แก้ member | ไม่ได้ | ได้ |
| เปิด/ปิด member | ไม่ได้ | ได้ |
| แก้ user role/status | ไม่ได้ | จำกัดตาม rules |

### 5.4 Spring authentication flow

Spring Boot ต้องมี Firebase Admin SDK และ filter/interceptor สำหรับตรวจ Firebase ID token:

```text
Angular Firebase Auth
        ↓ Authorization: Bearer Firebase ID Token
Spring Security Filter
        ↓ verifyIdToken()
โหลด users/{uid} จาก Firestore
        ↓ ตรวจ active + role
Controller → Service → DAO → Firestore
```

- token ผิด/หมดอายุ → `401 AUTHENTICATION_REQUIRED`
- token ถูกแต่ไม่มีสิทธิ์ → `403 ACCESS_DENIED`
- user document ไม่มีหรือ inactive → `403 ACCESS_DENIED`
- ห้ามเชื่อ role/memberId ที่ส่งจาก Angular
- Spring Admin SDK ใช้ service account เฉพาะ backend และเก็บ credential ใน secret manager/env เท่านั้น

## 5.5 REST API ของ Spring

Angular ห้ามเรียก Firestore ตรงใน production ให้เรียก Spring API เท่านั้น:

- `GET /api/v1/members`
- `GET /api/v1/members/{memberId}/seeds`
- `PUT /api/v1/members/{memberId}/seeds`
- `GET /api/v1/flowers`
- `POST /api/v1/flowers`
- `GET /api/v1/inventory`
- `POST /api/v1/admin/accounts` — ADMIN; สร้าง Firebase Auth user + users document
- `PATCH /api/v1/admin/accounts/{uid}` — ADMIN; แก้ username/role/memberId/active
- `POST /api/v1/admin/accounts/{uid}/reset-password` — ADMIN; reset ผ่าน Firebase Admin SDK
- `POST /api/v1/admin/members` — ADMIN
- `PATCH /api/v1/admin/members/{memberId}` — ADMIN
- `GET /api/v1/auth/me`

ใช้ JSON error envelope เดียวกันทุก endpoint และให้ service/DAO เป็นผู้เรียก Firestore ผ่าน Admin SDK

## 6. Firestore data model

### 6.0 สรุปว่าอะไรเก็บที่ไหน

| ข้อมูล | ที่เก็บ | หมายเหตุ |
| --- | --- | --- |
| internal email/password ของบัญชี | Firebase Authentication | ระบบสร้าง email ภายในจาก username; Firebase เก็บ password; แอปไม่แสดง internal email |
| username, role, memberId, active | Firestore `users/{uid}` | ใช้ผูก Firebase UID กับสิทธิ์และสมาชิก |
| ชื่อสมาชิกในเกม/ชื่อเล่น | Firestore `members/{memberId}` | `gameName`, `nickname`, `active` |
| ชื่อดอกไม้ | Firestore `flowers/{flowerId}` | `name`, `normalizedName`, `active` |
| เมล็ดที่สมาชิกมี | Firestore `members/{memberId}/seeds/{flowerId}` | ใช้ document path ป้องกันรายการซ้ำ |

Angular ไม่ควรอ่าน collection เหล่านี้โดยตรงใน production; Angular เรียก Spring API และ Spring ใช้ Firebase Admin SDK อ่าน/เขียน Firestore

### 6.1 `users/{uid}`

เก็บ role และ mapping ไปยัง member ห้ามเก็บข้อมูลเมล็ดใน document นี้

### 6.2 `members/{memberId}`

```json
{
  "gameName": "Muffin",
  "nickname": "มัฟ",
  "active": true,
  "seedVersion": 3,
  "createdAt": "serverTimestamp",
  "updatedAt": "serverTimestamp"
}
```

- memberId เป็น stable ID ห้ามใช้ array index
- gameName required ยาว 1–100 หลัง trim
- nickname nullable ยาวไม่เกิน 100
- active default true
- `seedVersion` number default 0
- ไม่ hard delete member

### 6.3 `flowers/{flowerId}`

```json
{
  "name": "กาแล็กซี",
  "normalizedName": "กาแล็กซี",
  "active": true,
  "createdByUid": "firebase-auth-uid",
  "createdAt": "serverTimestamp",
  "updatedAt": "serverTimestamp"
}
```

เพื่อกันชื่อซ้ำ ให้ `flowerId` เป็น deterministic ID จาก normalizedName เช่น SHA-256/base64url หรือ encode key ที่ตัดอักขระต้องห้ามแล้ว ใช้ helper เดียวกันทั้ง import และ runtime ห้ามใช้ random ID ตอนสร้าง flower

ห้าม rename flower ใน MVP เพราะจะทำให้ document ID และความสัมพันธ์เปลี่ยน ให้ปิด `active=false` แล้วสร้างชื่อใหม่แทน ถ้าต้อง rename จริงให้ทำ migration transaction แยก

### 6.4 `members/{memberId}/seeds/{flowerId}`

```json
{
  "flowerId": "flower-doc-id",
  "createdAt": "serverTimestamp"
}
```

subcollection นี้ทำให้ document path มี uniqueness โดยธรรมชาติ ไม่ต้องเก็บ array เมล็ดยาว ๆ ใน member document

### 6.5 `auditEvents/{eventId}` (optional MVP)

ห้ามให้ browser เขียน audit ตามใจ เพราะปลอมรายละเอียดได้ หากต้องการ audit ให้ใช้ Cloud Function trigger หรือ admin-only write ที่ตรวจ schema ครบ ใน MVP ให้ใช้ Firebase Console logs และ client error logs ก่อน

## 7. Normalization และ duplicate flower

ใช้ function เดียว:

1. null/ว่าง → validation error
2. Unicode NFC
3. trim
4. whitespace ต่อเนื่อง → ช่องว่างเดียว
5. lowercase ด้วย `toLocaleLowerCase('en-US')` หรือ helper ที่กำหนดตายตัว
6. สร้าง deterministic `flowerId`

`กาแล็กซี` กับ `กาแล็กซี่` ถือเป็นคนละชื่อ ห้าม fuzzy merge

การสร้าง flower ใช้ Firestore transaction:

1. normalize input
2. คำนวณ flowerId
3. อ่าน `flowers/{flowerId}`
4. ถ้ามีอยู่แล้วและ active ให้คืนรายการเดิม/แจ้ง duplicate
5. ถ้าไม่มี ให้ create ด้วย deterministic ID
6. ถ้า inactive ให้ถามผ่าน UI ว่าจะใช้รายการเดิมหรือไม่; ห้ามสร้างชื่อ normalized ซ้ำ

## 8. Firestore Security Rules และการป้องกันข้อมูล

สร้าง helper rules สำหรับ `isSignedIn`, `currentUser`, `isActiveUser`, `isAdmin`, `isSelf(memberId)` และห้ามเขียน rule ซ้ำหลายที่

หลักการ:

- เนื่องจาก production browser เรียก Spring API ไม่เรียก Firestore ตรง ให้ rules ปฏิเสธ client direct access เป็นค่าเริ่มต้น หรือจำกัดไว้เฉพาะ local Emulator tests
- Spring Admin SDK bypasses Firestore Rules ดังนั้น Spring ต้องตรวจ authentication/authorization เองทุก request
- หากเปิด direct access ใน local ต้องมี rules ตรวจ login, active user, ownership และ field ที่แก้ได้ครบ
- members/flowers/seeds/users ต้องไม่เปิด wildcard write
- ตรวจ field ที่อนุญาตด้วย `diff().affectedKeys()`
- ตรวจ type และขนาด string/array ทุก write
- ห้ามใช้ wildcard rule ที่เปิดทุก document

Rules ต้องผ่าน Firebase Emulator Rules Unit Tests อย่างน้อย:

- unauthenticated read/write ถูกปฏิเสธ
- direct unauthenticated read/write ถูกปฏิเสธ
- direct MEMBER เขียน seeds ตัวเองได้เฉพาะเมื่อ local rules mode เปิด
- direct MEMBER เขียน seeds คนอื่นไม่ได้
- direct ADMIN เขียนแทนได้เฉพาะเมื่อ local rules mode เปิด
- MEMBER เปลี่ยน role ไม่ได้
- inactive user อ่าน/เขียนไม่ได้
- flower duplicate ID ไม่สร้าง duplicate normalized name

## 9. Concurrency และ `seedVersion`

Spring DAO ใช้ Firestore transaction ผ่าน Firebase Admin SDK แทน optimistic locking แบบ SQL:

1. อ่าน `members/{memberId}` ใน transaction
2. รับ `expectedVersion` จากหน้าจอ
3. ถ้าไม่เท่ากับ `member.seedVersion` ให้หยุดและแสดง conflict
4. อ่าน/เขียน seed subcollection ใน transaction หรือใช้ transaction + batched writes ตามขนาดข้อมูล
5. เพิ่ม `seedVersion` ทีละ 1 เมื่อชุดเมล็ดเปลี่ยน

ตัวอย่าง:

```text
หน้าจอ A โหลด seedVersion = 3
หน้าจอ B โหลด seedVersion = 3
A บันทึกสำเร็จ → seedVersion = 4
B ส่ง expectedVersion = 3 → conflict
```

UI ต้องแสดง “ข้อมูลถูกแก้ไขจากอีกหน้าจอ กรุณาโหลดข้อมูลล่าสุด” และห้าม merge เงียบ ๆ

## 10. Spring Backend implementation

สร้าง package ตาม feature:

```text
guild-burapa-API/src/main/java/.../guildseedfinder/
  auth/
  member/
  flower/
  inventory/
  common/security/
  common/error/
  common/web/
```

ชั้นการทำงาน:

```text
Controller
  → Service/Manager
  → DAO
  → Firebase Admin SDK Firestore
```

ข้อกำหนด:

- ใช้ Java 25 LTS, Spring Boot 4.1.2, Maven
- ใช้ Spring Web, Validation, Security และ Firebase Admin SDK
- ไม่ใช้ JPA, PostgreSQL, JdbcTemplate หรือ Flyway
- ใช้ `@Transactional` เฉพาะ logic ในแอปที่จำเป็น แต่ Firestore atomicity ต้องใช้ transaction/batch ของ Firestore เป็นหลัก
- DAO ห้ามส่ง Firestore `DocumentSnapshot` ออกจากชั้น data access; map เป็น DTO/domain model
- error mapping ต้องแปลง Firebase exceptions เป็น HTTP status ที่กำหนด
- service account credential ต้องอ่านจาก environment/secret file นอก repo
- เพิ่ม health endpoint ตรวจ Spring process และ Firestore connectivity

environment ขั้นต่ำ:

```text
FIREBASE_PROJECT_ID=burapa-ed6dd
FIREBASE_INTERNAL_EMAIL_DOMAIN=burapa-ed6dd.firebaseapp.com
GOOGLE_APPLICATION_CREDENTIALS=/run/secrets/firebase-service-account.json
CORS_ALLOWED_ORIGINS=http://localhost:4201,http://127.0.0.1:4201
SERVER_PORT=8082
```

สร้าง `.env.example` เท่านั้น ห้าม commit service-account JSON

## 11. Angular services และ state

สร้าง/ปรับ:

- `AuthService`
- `AuthInterceptor` สำหรับ Bearer Firebase ID token
- `AuthGuard`, `AdminGuard`
- `LegacyBrowserFlowerInventoryService`
- `MemberAdminService`
- `FlowerService`
- global API/Firebase error mapper

ใช้ Observable/Signals ตามรูปแบบ Angular project เดิม แต่ห้าม component ผูกกับ Firestore โดยตรง ให้เรียก Spring API ผ่าน service เท่านั้น

### 10.1 Member seed page

```ts
type LoadState = 'idle' | 'loading' | 'success' | 'empty' | 'error';
type SaveState = 'idle' | 'saving' | 'success' | 'error' | 'conflict';
```

- เปลี่ยนสมาชิกยกเลิก stream เก่าด้วย `switchMap` หรือ equivalent
- เก็บ seedVersion จาก member document
- save ส่ง expectedVersion
- save disabled ระหว่าง load/save หรือไม่มีการเปลี่ยน
- success หลัง Spring API ที่ทำ Firestore transaction สำเร็จเท่านั้น
- conflict มีปุ่ม “โหลดข้อมูลล่าสุด” ปุ่มเดียว
- request คนเก่าห้ามทับสมาชิกคนใหม่

### 10.2 Flower search

Firestore ไม่รองรับ contains search แบบฐานข้อมูลทั่วไป และ browser ไม่เรียก Firestore ตรง จึงให้ Spring โหลด/ค้นตามวิธีนี้เพราะมีดอกไม้ประมาณ 334 ชนิด:

1. Angular เรียก `GET /api/v1/flowers` หลัง login
2. cache ใน memory ของ service
3. ค้นหา/กรองด้วย normalized string ใน client
4. ใช้ `debounceTime(250)`, `distinctUntilChanged()` และ `switchMap`
5. refresh cache หลัง POST flower สำเร็จ

ห้ามเปิดปุ่มเพิ่ม flower เมื่อสถานะเป็น error หรือยัง loading; เปิดเมื่อค้นสำเร็จและไม่พบ exact normalized match เท่านั้น

### 10.3 Overview

- เรียก `GET /api/v1/members` และ `GET /api/v1/flowers`
- เรียก `GET /api/v1/inventory` ให้ Spring/DAO รวม seed subcollections จาก Firestore
- แสดงทุก flower รวมรายการที่ไม่มี owner
- owners แสดงเฉพาะ member active
- sort member ตาม gameName แล้ว memberId
- ถ้าข้อมูลไม่ครบ/บาง read ล้มเหลว ให้แสดง error ไม่แสดงเป็นไม่มีเจ้าของ

## 11. Migration จากข้อมูลเดิม

### 11.1 Source

- `starter-guild-members.ts`
- `starter-flower-names.ts`
- localStorage export จากแต่ละ browser

### 11.2 Export

สร้าง utility ดาวน์โหลด JSON:

```json
{
  "schemaVersion": 1,
  "exportedAt": "2026-10-26T12:00:00Z",
  "members": [],
  "flowers": [],
  "memberSeeds": []
}
```

ห้าม upload localStorage อัตโนมัติโดยไม่ให้ผู้ใช้ตรวจไฟล์ก่อน

### 11.3 Import

ใช้ Firebase Emulator ก่อน แล้วค่อย import production ด้วยสคริปต์ที่ใช้ Firebase Admin SDK จากเครื่องที่มี service account อย่างปลอดภัย ห้ามใส่ service-account JSON ใน repo

กติกา:

1. dry-run เป็น default
2. `--apply` เท่านั้นจึงเขียนจริง
3. validate schemaVersion และ required fields
4. import members ก่อน flowers แล้ว seeds
5. deterministic flower IDs ทำให้ rerun ไม่ซ้ำ
6. export หลายเครื่องที่ seed ต่างกันใช้ union และสร้าง warning report
7. ห้ามลบข้อมูล Firestore ที่มีอยู่จากการ rerun
8. สรุป created/updated/unchanged/skipped/warnings
9. backup/export Firestore ก่อน production import
10. ตรวจตัวอย่างอย่างน้อย 3 สมาชิกและ 5 ดอกไม้

## 12. Testing

### 12.1 Angular unit tests

- auth state/login/logout
- guard MEMBER/ADMIN
- Spring API error mapping
- flower normalization/deterministic ID
- search debounce/filter/exact match
- save disabled และ success หลัง transaction
- stale seedVersion แสดง conflict
- response เก่าไม่ทับสมาชิกใหม่

### 12.2 Firebase Emulator tests

- Authentication users สำหรับ anonymous/member/admin/inactive
- Firestore rules matrix ตามข้อ 8
- transaction conflict
- duplicate flower ID
- member active/inactive filtering
- seed write ownership

### 12.3 Manual acceptance

| # | ขั้นตอน | ผลที่ต้องได้ |
| --- | --- | --- |
| 1 | login ด้วย Firebase account | เข้าเว็บและเห็นข้อมูลของตนเอง |
| 2 | MEMBER แก้ seed ตัวเอง | บันทึกสำเร็จ |
| 3 | MEMBER แก้ URL/ID คนอื่น | Spring API ตอบ 403 |
| 4 | ADMIN แก้แทนสมาชิก | บันทึกสำเร็จ |
| 5 | เปิดสอง browser แล้วบันทึกชนกัน | หน้าที่เก่าได้ conflict |
| 6 | เพิ่ม flower ชื่อซ้ำต่าง case/space | ไม่เกิด document ซ้ำ |
| 7 | ปิด member | ไม่เป็น owner ใน overview |
| 8 | ปิด network แล้วค้นหา | แสดง error ไม่ใช่ empty และไม่มีปุ่มเพิ่ม |
| 9 | refresh/deploy ใหม่ | ข้อมูลยังอยู่ |
| 10 | ใช้ Emulator + Spring integration test | ทุก security case ผ่าน |

## ## 13. Firebase local development

ใช้ project `burapa-ed6dd` เท่านั้น ไม่สร้าง dev/prod project ใหม่ตามตัวอย่างเก่า โค้ดแยกเป็น `guild-burapa-UI` และ `guild-burapa-API` แล้ว; ไม่มี `backend/` ซ้อนใน API repo และใช้ Maven โดยตรง

- Node 24.22.1, Angular/CLI 22.2.3 และ Java 25 LTS (Temurin 25.0.5 ผ่านการทดสอบ)
- Angular 4201, Spring Boot 8082, Firestore Emulator 8083, Auth Emulator 9098, Emulator UI 4001
- API repo เป็นเจ้าของ Auth/Firestore Emulator config; ตรวจพอร์ตก่อนเริ่มและใช้ suite เดิมถ้ารันอยู่ ห้ามเปิดซ้ำ
- ไม่เปิด Hosting Emulator ใน workflow นี้ ไม่แตะ process 8080/4200
- local profile ต้องใช้ loopback emulator hosts ทั้งคู่ และไม่โหลด credential จริง
- production Angular ต้องปิด Emulator; Backend live ต้องไม่มี emulator variables

คำสั่งตรวจจาก UI repo:

```powershell
npm test
npm run build
```

คำสั่งตรวจจาก API repo หลังตั้ง JAVA_HOME เป็น JDK 25:

```powershell
mvn clean verify
```

การรัน local แบบครบใช้ค่าตาม [firebase/README.md](firebase/README.md) และ [API README](https://github.com/NaphatTor/guild-burapa-API/blob/main/README.md) ไม่ใช้ project/port ตัวอย่างเก่า

## 14. Deploy

ผู้ใช้อนุมัติ deploy รุ่นทดลองวันที่ 2026-10-28: Firebase Hosting Spark และ Spring Boot บน Render Free เท่านั้น ห้ามผูกบัตร เปิด Cloud Billing/Blaze ใช้ Cloud Run หรือบริการเสียเงิน การอนุมัติ commit/push ไม่รวม deploy ครั้งถัดไปโดยอัตโนมัติ

- Backend live: `https://guild-burapa-api.onrender.com`; Java 25 LTS, Docker, Singapore, Free 0.1 CPU / 512 MB, profile `live`, `0.0.0.0` และ Render `PORT` โดยไม่มี emulator environment
- Angular production ใช้ `https://guild-burapa-api.onrender.com/api/v1` และปิด Emulator; CORS เฉพาะ `https://burapa-ed6dd.web.app` กับ `https://burapa-ed6dd.firebaseapp.com`
- Firebase project `burapa-ed6dd` ยังคง Spark; Firestore Standard `(default)` ใน `asia-southeast1`, production-mode rules ปฏิเสธ client direct access, ไม่เปิด paid backups; Email/Password เปิดแล้ว
- Starter production dry-run/backup/apply/rerun ผ่าน 13 สมาชิก / 65 flowers / 79 links; rerun created/updated ศูนย์ โดยใช้ mapping เดิม ไม่คัดลอกทั้ง Emulator และไม่อ่าน/เปลี่ยน localStorage
- ADMIN username เลือกโดยเจ้าของและกรอกรหัสผ่านใน Firebase Console โดยตรง; ตรวจ Auth UID แล้วสร้าง profile/reservation แบบ atomic create-only ไม่เปิด bootstrap endpoint สาธารณะ
- local Docker ยังใช้ไม่ได้ จึงตรวจ image build/start จาก Render ตามที่อนุมัติ การเริ่ม process ครั้งแรกประมาณ 91 วินาที; warm readiness ผ่าน ไม่ใช่หลักฐาน idle wake, RAM benchmark หรือ sustained load

ดูหลักฐานและข้อจำกัดล่าสุดใน [คู่มือ UI deploy](firebase/deployment.md) และ [API deployment](https://github.com/NaphatTor/guild-burapa-API/blob/main/docs/deployment.md) รายการ browser/Hosting/MEMBER/persistence/restore/rollback ที่ยังไม่ทดสอบต้องคง pending ห้ามถือว่า build ผ่านแล้ว acceptance ผ่านทั้งหมด

15. Backup และ rollback

- export Firestore ก่อน import ใหญ่หรือแก้ rules สำคัญ
- เก็บ export แยกจาก repo และจำกัดสิทธิ์ไฟล์
- ทดสอบ restore ใน dev project/Emulator ก่อน
- Hosting rollback ใช้ Firebase Hosting release ก่อนหน้า
- Rules rollback ใช้ไฟล์ rules version ก่อนหน้า แล้ว deploy
- ถ้าข้อมูลถูกเขียนผิด ให้ restore ไป project สำรองหรือใช้ script แก้แบบตรวจรายการก่อน ห้าม delete ทั้ง collection โดยตรง
- เก็บ deployment timestamp, project, commit และผล smoke test

## 16. ลำดับที่ Codex ต้องทำ

### Phase 0 — Inspect

1. อ่าน Angular project, package.json, routing, environment และ services เดิม
2. รัน build/test เดิม
3. ตรวจ git status
4. ตรวจว่ามี Firebase config เดิมหรือไม่

### Phase 1 — Firebase foundation

1. เพิ่ม Firebase SDK/config
2. เพิ่ม emulator config
3. สร้าง rules/indexes
4. สร้าง AuthService/guards
5. สร้าง Spring Boot backend skeleton + Firebase Admin SDK
6. สร้าง users/members/flowers/seeds DAO และ REST API

### Phase 2 — Data migration

1. ทำ export localStorage
2. ทำ import dry-run/apply
3. ทดลองใน Emulator
4. ตรวจ count และตัวอย่าง

### Phase 3 — UI integration

1. login/change-password ตาม Firebase Auth flow
2. เปลี่ยน LegacyBrowserFlowerInventoryService
3. ปรับ member seeds page
4. ปรับ overview page
5. ปรับเพิ่ม flower/error/conflict state
6. เพิ่ม admin member page แบบเรียบง่าย

### Phase 4 — Tests/deploy

1. unit tests
2. Spring integration tests + Emulator
3. rules tests สำหรับ direct access ที่เปิดใช้ใน local
4. build ด้วย Node 24.22.1 และ Java 25 LTS
5. deploy backend dev/staging
6. deploy Firebase Hosting dev/staging
7. smoke test
8. production deploy หลัง backup/export

## 16.1 ตารางเลือก Model และ Effort ระหว่างทำงาน

ใช้ตารางนี้ก่อนเริ่มแต่ละช่วง เพื่อประหยัด token โดยไม่ลดคุณภาพในงานที่มีความเสี่ยง:

| ช่วงงาน | งานหลัก | Model | Effort |
| --- | --- | --- | --- |
| Phase 0 | อ่าน repo, ตรวจ Angular, ตรวจโครงสร้างเดิม | GPT-6.1 Sol | Medium |
| Phase 1 ช่วง config | Node, Angular, Firebase config เบื้องต้น | GPT-6 Luna | Low |
| Phase 1 ช่วง architecture | Firebase project, Auth, Firestore collections | GPT-6.1 Sol | High |
| Phase 1 ช่วง backend | Spring Boot + Firebase Admin SDK | GPT-6.1 Sol | Medium |
| Phase 1 ช่วง security | ID Token verification, Spring Security, role | GPT-6.1 Sol | High |
| Phase 1 ช่วง data access | DAO อ่าน/เขียน Firestore | GPT-6.1 Sol | Medium |
| Phase 1 ช่วง API | REST API สมาชิก/ดอกไม้/เมล็ด | GPT-6.1 Sol | Medium |
| Phase 2 | export/import และตรวจข้อมูลเดิม | GPT-6.1 Sol | High |
| Phase 3 ช่วง auth | Angular Auth, interceptor, guard | GPT-6.1 Sol | Medium |
| Phase 3 ช่วงหน้าเว็บ | Member Seeds และ Guild Overview | GPT-6.1 Sol | Medium |
| Phase 3 ช่วง admin | หน้าจัดการสมาชิก/บัญชี | GPT-6.1 Sol | Medium |
| Phase 4 ช่วง unit test | test ทั่วไปและ mock | GPT-6 Luna | Low–Medium |
| Phase 4 ช่วง security test | Emulator rules และ Spring integration | GPT-6.1 Sol | High |
| Phase 4 ช่วง debug | test fail หรือ bug หลายไฟล์ | GPT-6.1 Sol | High |
| Phase 4 ช่วง deploy | Firebase Hosting และ backend deploy | GPT-6 Luna สำหรับ hosting; GPT-6.1 Sol Medium สำหรับ backend | Low–Medium |
| Final review | ตรวจทั้งระบบก่อนส่งงาน | GPT-6.1 Sol | High |

### กติกาการสลับแบบประหยัด

```text
งานเล็ก/แก้ข้อความ/ตั้งค่า       → GPT-6 Luna + Low
งานพัฒนาหลักหลายไฟล์              → GPT-6.1 Sol + Medium
สิทธิ์/ความปลอดภัย/ข้อมูลชนกัน    → GPT-6.1 Sol + High
test fail หลังตรวจหนึ่งรอบ         → สลับเป็น GPT-6.1 Sol + High
```

- เริ่มงานด้วยค่าต่ำสุดที่เหมาะกับความเสี่ยง ไม่ใช้ High ทั้งโปรเจกต์
- ถ้า Medium ทำงานสำเร็จและ test ผ่าน ไม่ต้องเปลี่ยนเป็น High
- ถ้าเจอ error ให้ใช้ Medium ตรวจรอบแรกก่อน; ค่อยใช้ High เมื่อยังหาสาเหตุไม่ได้
- ไม่ต้องใช้ GPT-6 Astra/Extra High กับ CRUD หรือการตั้งค่า Firebase ทั่วไป
- ก่อนเปลี่ยน model/effort ให้สั่ง Codex สรุปสถานะ ไฟล์ที่แก้ และ error ล่าสุด เพื่อให้รอบใหม่ต่อได้ไม่เสีย context

## 17. Definition of Done

- [x] Angular/CLI 22.2.3 และ Node 24.22.1 ถูกล็อกใน project files
- [x] Firebase Auth login/logout ทำงานใน local Emulator
- [x] Spring MEMBER/ADMIN authorization ผ่าน local Emulator integration tests
- [x] Firestore rules ไม่เปิด public และ local direct-access tests ผ่าน
- [x] MEMBER แก้ seed ตัวเองได้แต่แก้คนอื่นไม่ได้ (ตรวจผ่าน local Emulator)
- [x] ADMIN แก้แทนได้ (ตรวจผ่าน local Emulator)
- [x] หน้าปัจจุบันใช้ Spring API/Firestore เป็น source of truth; localStorage เดิมเก็บไว้เป็น migration source และไม่ถูกลบ
- [ ] สองเครื่องเห็นข้อมูลชุดเดียวกัน
- [ ] refresh/redeploy แล้วข้อมูลยังอยู่
- [x] seedVersion conflict ไม่ทับข้อมูลใหม่ (Emulator concurrent save ได้หนึ่ง 200 และหนึ่ง 409)
- [x] flower normalized ซ้ำไม่สร้าง document ซ้ำ; UI ตรวจ exact match และเสนอสร้างชื่อที่เป็น substring ได้
- [x] overview รวม flower ไม่มี owner และตัด owner inactive (local API integration และ frontend tests)
- [x] API/Firestore error ไม่กลายเป็น empty state (local outage และ DOM tests)
- [x] เครื่องมือ export/import มี offline dry-run และ Emulator apply/rerun ไม่ซ้ำ (starter 13 สมาชิก / 65 flowers / 79 seed links; ยังไม่มี export จาก browser จริง)
- [x] ผู้ใช้ยืนยันใช้ข้อมูลตั้งต้นเท่านั้น ไม่มีข้อมูลกรอกจริงใน localStorage จึงไม่ต้องรับ browser export; หากมีข้อมูลจริงภายหลังต้องตรวจ source/identity ก่อนรวม
- [x] ไม่พบ service-account JSON, private key หรือรหัสผ่านใช้งานจริงในไฟล์ที่ Git มองเห็น; ค่ารหัสผ่านใน tests เป็น fixture จำลองเท่านั้น
- [x] firestore.rules ไม่เปิด public
- [x] local Emulator/frontend checks ผ่าน และ production manual ADMIN/MEMBER acceptance ผ่านตามหลักฐานล่าสุด; Maven live credential smoke ยังคง skipped
- [x] Spring backend deploy สำเร็จบน Render Free; ดู deployment evidence ด้านล่าง
- [x] Firebase Hosting deploy สำเร็จบน Spark ที่ burapa-ed6dd.web.app
- [x] backup/export ก่อน production starter migration และก่อน temporary MEMBER write acceptance; สำรองนอก Git
- [ ] rollback hosting/rules ทดลองแล้ว
- [x] README และคู่มือมี setup, emulator, test, import, deploy และ rollback procedure; ยังไม่อ้างว่าทดลอง rollback production แล้ว
- [x] README มี setup/local Emulator/build/test และระบุ deployment/migration/rollback ที่ยัง pending ตามจริง
- [x] production backend URL จริง https://guild-burapa-api.onrender.com/api/v1 พร้อม exact Hosting CORS และปิด Emulator ตามการอนุมัติ deploy

### สถานะงาน Backend ณ 2026-10-27

- [x] สร้าง Spring Boot 4.1.2 + Java 24 + Maven พร้อม local/live profiles และ Firebase Admin SDK
- [x] ตรวจ Firebase Bearer token, โหลด `users/{uid}` จาก Firestore และปฏิเสธบัญชีที่ไม่มีหรือ inactive
- [x] เพิ่ม `GET /api/v1/auth/me` และจำกัดเส้นทาง admin ด้วย role จาก Firestore
- [x] เพิ่มการอ่าน active members/flowers, สร้าง flower ด้วย normalized deterministic ID และ inventory overview
- [x] เพิ่มการอ่าน/บันทึก seeds ผ่าน Firestore transaction พร้อมตรวจ ownership และ `seedVersion` conflict
- [x] เพิ่ม process/readiness health checks และ JSON error responses
- [x] `mvn clean verify` ผ่านบน Java 24: 49 tests ผ่าน, ไม่มี failures/errors; live credential smoke test 1 รายการถูกข้าม
- [x] ทดสอบ Firestore DAO/transactions กับ Firebase Emulator ใน Phase 3: 13 API groups รวม concurrent save และ direct-access denial; automated Maven tests ยังเป็น unit/MockMvc ไม่ใช่ Emulator suite
- [x] เพิ่ม Admin APIs สำหรับสร้าง/แก้บัญชีและสมาชิก รวมถึง reset password พร้อม ADMIN/validation/unit tests และทดสอบทั้งห้า endpoint กับ local Emulator ใน Phase 3
- [x] เชื่อม Angular services กับ Spring API และทดสอบ 8 real HttpClient groups ผ่าน Emulator; Member Seeds, Overview และ Admin UI เชื่อม services แล้ว
- [ ] ทำ migration export/import ตามข้อ 11 และดำเนิน deploy/acceptance tests ตามข้อ 14–15

### ผลแก้ Final Review ณ 2026-10-27 (local เท่านั้น)

- [x] คง Angular zoneless configuration และเพิ่ม `ChangeDetectorRef.markForCheck()` ใน Member Seeds/Overview หลัง async และ debounce; Admin ใช้วิธีเดียวกันอยู่แล้ว
- [x] เพิ่ม Angular TestBed DOM regression tests 7 รายการ ใช้ template จริง, AOT และ jsdom; ไม่สั่ง `detectChanges()` หลัง API/debounce เพื่อไม่กลบบั๊ก
- [x] `npm test` รวม 51 รายการผ่าน (Auth 9, API 8, Member Seeds 8, Overview 7, Admin 12, DOM 7); `npm run build` ผ่าน
- [x] ตรวจความไวของ DOM tests ใน bundle จำลอง: นำ render notification ออกแล้วล้มเหลว 5 tests; กลับไปใช้ substring duplicate check แล้วล้มเหลว 1 test โดยไม่แก้ source จริงเพื่อทดสอบนี้
- [x] Browser local recheck กับ Backend/Emulator จริง: Member Seeds และ Overview โหลดเสร็จโดยไม่คลิกซ้ำ, ผลค้นหา debounce อัปเดตเอง, substring มีปุ่มสร้างแต่ exact normalized duplicate ไม่มี, Admin โหลดรายชื่อได้เอง (การส่งฟอร์ม async success/error ตรวจผ่าน DOM test doubles)
- [x] หยุดเฉพาะ Backend local ของโปรเจกต์ที่ล็อก JAR และรัน `mvn clean verify` ใหม่ผ่านด้วย Java 24.0.1/Maven 3.9.12: 49 ผ่าน, 1 live credential test skipped; settings ชั่วคราวถูกลบและ global settings ไม่เปลี่ยน
- [ ] full Emulator integration harness แบบทำซ้ำได้ใน repo (ผล Phase 3 เดิมมาจาก temporary local harness); DOM tests ใช้ test doubles ไม่ใช่ end-to-end server tests
- [ ] acceptance สองเครื่อง, persistence หลัง redeploy/restart, backup/restore และ rollback
- [ ] production readiness: backend URL ยังเป็น placeholder, ยังไม่ deploy Backend/Hosting และยังไม่ทดสอบ live credential

### Migration tooling ณ 2026-10-27 (Emulator เท่านั้น)

- [x] เพิ่ม helper export เฉพาะสอง legacy keys โดยไม่แก้/ลบ localStorage; ทดสอบกับ jsdom fixture ไม่ใช่ browser จริง
- [x] เตรียม canonical export version 1, offline validation/counts/duplicates, private reports/member mapping และ Emulator preflight
- [x] Emulator importer เพิ่มเฉพาะข้อมูลที่ขาด รักษา metadata/seed เดิม ไม่สร้าง Auth user และไม่ลบข้อมูล; รัน starter ซ้ำ created/updated เป็นศูนย์
- [x] UI build และ tests 56 รายการผ่าน; Java 24 clean verify: 58 ผ่าน / 1 live credential smoke skipped รวม migration unit 8 และ Emulator integration 1
- [x] คู่มือ export/review/import, identity mapping, account memberId และวิธี bootstrap ADMIN เฉพาะ Emulator: [migration/README.md](migration/README.md)
- [x] ยืนยัน source เป็น starter เท่านั้น: 13 สมาชิก / 65 flowers / 79 seed links, invalid/duplicates/warnings เป็นศูนย์; สำรอง export นอก repo และเทียบ hash ตรงกัน
- [x] ตรวจ Emulator ที่มี starter อยู่แล้วและ apply ซ้ำสองรอบ: created/updated เป็นศูนย์; ไม่อ่านหรือแก้ localStorage
- [ ] หากมี browser export จริงหรือขยาย catalog ในอนาคต ต้องตรวจแหล่งข้อมูล/identity ก่อนรวม; historical createdByUid คงเป็น null
- [ ] ยืนยัน ADMIN คนแรกและ account-to-member mapping จริง; ยังไม่ได้สร้าง/เปลี่ยนบัญชีด้วย migration tool
- [ ] ตรวจ persistence/backup/restore/rollback และ production migration/deploy ภายใต้คำสั่งแยก; production API URL ยังเป็น placeholder

### Java 25 LTS และ Backend cold start ณ 2026-10-27

ข้อกำหนด Java 25 LTS แทน Java 24 ตามการอนุมัติล่าสุด; ผลทดสอบ Java 24 ด้านบนคงไว้เป็นประวัติ ไม่ใช่ผล container ปัจจุบัน

- [x] Maven target/Enforcer และ setup/migration docs ใช้ Java 25 LTS; Temurin 25.0.5 clean verify ผ่าน 61 / live credential smoke skipped 1
- [x] Angular build และ tests 67 รายการผ่าน รวม safe read retry, ไม่มี mutation retry, logout cancellation, profile ช้ากว่า 10 วินาที และ DOM connection/error/manual retry
- [x] GET/HEAD ลองได้สูงสุด 3 attempts, timeout 30 วินาที/attempt, delay 1/2 วินาที เฉพาะ transient failures; write timeout 10 วินาที ไม่มี automatic retry
- [x] เตรียม Dockerfile Java 25, non-root runtime, build-context allowlist, live CORS/PORT และ entrypoint checks 6 cases; ดู [API container evaluation](https://github.com/NaphatTor/guild-burapa-API/blob/main/docs/container-evaluation.md)
- [ ] Docker image build, container health และ RAM/cold start ภายใต้ 512 MB / 0.1 CPU: Docker Engine ยังไม่พร้อม จึงยังไม่ทดสอบและไม่วนแก้เครื่อง
- [ ] ประเมิน Render wake-up จริงหลังได้รับคำสั่งสร้าง Free resource แยก; ยังไม่เลือก/deploy host

คง Firebase Hosting Spark, ไม่ผูกบัตร, ไม่เปิด Blaze, ไม่ใช้ Cloud Run และยังไม่ทำ ADMIN/bootstrap/import production

### Experimental deployment ณ 2026-10-28

ผลก่อนหน้าในเอกสารนี้เป็นหลักฐานตามวันที่เดิม; สถานะปัจจุบันใช้รายการนี้ร่วมกับคู่มือ deploy

- [x] UI production config ใช้ Backend HTTPS URL จริง; Angular build และ 67 tests ผ่าน
- [x] Render Free image build และ live start ผ่าน; runtime Java 25.0.4.1, Spring Boot 4.1.2, port 10000, ใช้ external runtime secret เท่านั้น
- [x] health 200, warm Firestore readiness 200, missing Bearer 401 และ CORS allow/deny ผ่านจริง (readiness ครั้งแรก 503 ขณะเริ่มเชื่อมต่อ)
- [x] API Java 25.0.5 clean verify: 68 ผ่าน / Emulator integration opt-in skipped 1 รวม live Firebase credential smoke และ production migration safeguards 7 tests
- [x] Firebase Spark, Standard Firestore `(default)` / Singapore, deny-all client rules และ Email/Password พร้อม โดยไม่เปิด billing/card/Blaze
- [x] Production starter dry-run, backup นอก Git, apply และ rerun ผ่าน 13/65/79; rerun created/updated ศูนย์; importer Emulator เดิมไม่ถูกแก้
- [x] ตรวจ Auth account แล้วสร้าง ADMIN profile และ username reservation แบบ create-only โดยไม่อ่านรหัสผ่าน
- [x] Hosting publish (ผู้ใช้รัน CLI) และ browser ADMIN login/session/logout, seed save/read-back, Overview/search และ Admin page read ผ่านบน URL จริง; seed ที่เปลี่ยนชั่วคราวใน smoke test คืนครบแล้วโดยรักษาข้อมูลอื่น
- [x] Live MEMBER permission checks ผ่านด้วยบัญชี/สมาชิกสมมติที่เจ้าของอนุมัติ และลบข้อมูลทดสอบครบหลังตรวจ
- [x] ตรวจ cold-start connection/error/manual retry จริง: เก็บ Firebase session และไม่แจ้งรหัสผ่านผิด; ข้อจำกัด manual return ของรุ่นเก่าถูกแก้และทดสอบ MEMBER access-denied → inventory อัตโนมัติใน follow-up ด้านล่าง
- [ ] จับเวลา provider idle wake ซ้ำ, sustained RAM/load, two-device conflict และ persistence หลัง restart/redeploy
- [ ] Full-production restore และ release rollback rehearsal; synthetic Emulator restore ผ่านตามหลักฐานด้านล่าง

### Retry navigation follow-up ณ 2026-10-28 (เผยแพร่ Hosting แล้ว)

- [x] กด retry จาก access-denied แล้ว profile สำเร็จ จะกลับไป inventory ที่ปลอดภัยอัตโนมัติ ไม่ต้องกดลิงก์ซ้ำ
- [x] MEMBER ที่ไม่มีสิทธิ์ Admin ไม่ถูก redirect อัตโนมัติเพียงเพราะ signed in; guards และข้อจำกัด return URL เดิมไม่เปลี่ยน
- [x] ล้าง pending navigation หลัง retry ล้มเหลว/ถูกปฏิเสธ/logout เพื่อไม่ให้ token refresh ภายหลังพาเปลี่ยนหน้าโดยไม่ตั้งใจ
- [x] เพิ่ม AOT DOM regressions 4 รายการที่ใช้ Router และ role guards จริง; implementation เดิมล้มเหลว 2 tests, หลังแก้ DOM 14/14 ผ่าน; aggregate 71 tests และ production build ผ่าน
- [x] ผู้ใช้อนุมัติและรัน Hosting-only deploy ของ source commit `1078e81`; ตรวจ HTTPS 200, `main-CPY4AXGN.js` และ login chunk ตรงกับ build ที่ผ่าน 71 tests; browser signed-out /admin ส่งไป login ถูกต้อง
- [x] Browser MEMBER cold-start/manual retry จริงจาก access-denied กลับ inventory อัตโนมัติหลัง explicit retry โดยไม่กรอกรหัสผ่านซ้ำ; เก็บหลักฐานต่างหากจาก DOM tests
- [x] เจ้าของอนุมัติบัญชีและสมาชิกสมมติแยกสำหรับ live MEMBER test; ไม่ผูกกับสมาชิกจริง และ exact-ID cleanup/readback ผ่าน

### MEMBER acceptance / recovery follow-up (2026-10-28)

- [x] Read-only production profile inspection: one ADMIN, no MEMBER; no inferred account/member mapping or production mutation.
- [x] Owner explicitly approved isolated synthetic member and temporary MEMBER identity with a securely generated random password; no real-member mapping, secret output or Git credential.
- [x] Live MEMBER login/reload/logout, direct API and browser self seed save/restore/readback, cross-member API 403, all five Admin API 403 and Admin route denial, Overview/search, natural cold-start and explicit retry from access-denied to inventory.
- [x] Exact-ID SDK cleanup removed the temporary Auth/profile/reservation/member/seed data; original Auth UID set and all 160 pre-existing Firestore documents including update times unchanged; local password file removed.
- [x] Recovery guide aligned with the two repos: [API backup/restore/rollback](https://github.com/NaphatTor/guild-burapa-API/blob/main/docs/backup-restore-rollback.md); private snapshots outside Git and compensating API saves instead of additive importer replay.
- [x] Java 25.0.5 clean verify with synthetic Emulator restore/import: 70 tests, 69 passed, one live smoke skipped; tagged-value recovery, identical rerun and stale-write rejection passed. No production restore or release rollback performed.
- [x] ADMIN login-route and subsequent MEMBER access-denied-route browser cold-start recovery verified separately; neither required password reentry after the safe error.

## 18. สิ่งที่ Codex ไม่ต้องถาม

ไม่ต้องถามว่าจะใช้ Java, Spring Boot, DAO, Firebase Auth, Firestore หรือ REST API หรือไม่ เพราะรอบนี้ล็อกเป็น Firebase + Spring Boot แล้ว

อาจขอเฉพาะสิ่งที่สร้างแทนไม่ได้จริง:

- Firebase project ID และสิทธิ์ deploy
- Firebase web config ของ dev/prod
- Spring backend hosting/Cloud Run permission และ backend URL
- Firebase service account หรือ workload identity สำหรับ backend
- รายชื่อ email ของผู้ใช้ที่จะสร้างใน Firebase Authentication
- localStorage export จากเครื่องอื่น

แม้ยังไม่มีข้อมูลเหล่านี้ Codex ต้องทำ local code, Emulator, rules tests, migration script, `.env.example` และ hosting config ให้เสร็จก่อน

## 19. เอกสารอ้างอิง

- Firebase Authentication: https://firebase.google.com/docs/auth
- Cloud Firestore: https://firebase.google.com/docs/firestore
- Firestore Security Rules: https://firebase.google.com/docs/firestore/security/get-started
- Firestore transactions: https://firebase.google.com/docs/firestore/manage-data/transactions
- Firebase Emulator Suite: https://firebase.google.com/docs/emulator-suite
- Firebase Hosting: https://firebase.google.com/docs/hosting
- Angular version compatibility: https://angular.dev/reference/versions
- Angular releases: https://angular.dev/reference/releases


### Transaction and uncertain-save checkpoint — 2026-10-28 (not deployed)

- [x] Checked-in real DAO/Firebase SDK Emulator regressions: simultaneous seeds 200+409 without overwrite; normalized flower 201+409 and one document; pending provisioning resumes the same UID at four stages. No mocked transactions.
- [x] Real DAO late-commit test demonstrates that an unchanged read does not prove final failure and an old-version replay cannot overwrite newer data.
- [x] Member Seeds keeps an ambiguous write draft, locks edits/re-submission/member switching, and uses authenticated GET to compare the latest version/set. Higher matching data requires explicit acceptance; higher different data is conflict; unchanged/unavailable data stays unconfirmed. No automatic write retry or timeout extension.
- [x] Regression-first FE tests and AOT/TestBed DOM checks cover late result, conflicts, dependency failure, draft retention and account/permission cleanup; guards remain fail-closed. Classification is extracted locally without DAO/system refactoring or dependency upgrades.
- [x] Angular tests 86/86 and production build passed. Java 25.0.5 clean verify with transaction/import/restore Emulator opt-ins: 104 discovered, 103 passed, one live credential smoke skipped, no failures/errors. All necessary local Emulator tests actually ran.
- [x] Production static config and staged diff/secret patterns reviewed; no credentials/private exports/build/cache/Emulator data included. Original guild/checkpoint preserved. No production reads/writes, deployment or new scheduled task.
- [ ] Deploy these new UI/API revisions after the owner's separate instruction, then perform the separately scoped post-deploy checks. Current-revision container/production smoke, sustained RAM/load, two-device/post-redeploy persistence, full-production restore and actual release rollback remain pending.

See [release checkpoint and exact procedure](firebase/release-checkpoint.md) and [uncertain-save limitations](firebase/save-recovery.md). No operation receipt exists: matching state cannot identify the writer and unchanged state cannot establish final non-commit. Draft/recovery context is in memory, not durable through browser refresh/navigation/logout. Historical deployment/MEMBER evidence above is not evidence that this new revision is live.
