// ตรวจ firebase.json จริงผ่าน Firebase Hosting Emulator (local เท่านั้น)
// ใช้ dist/ ที่ build แล้ว: รัน `npx ng build --configuration production` ก่อน
// ไม่ build เอง ไม่ deploy ไม่แตะ firebase.json
// ตรวจแบบ hard (FAIL ทำให้ exit 1): (a) GET / ได้ 200 และมี <app-root, (b) SPA rewrite ได้ body เหมือน GET / ทุก byte,
// (e) ไฟล์ JS ที่ index.html อ้างถึงได้ 200 และ content-type เป็น javascript, (f) ปิด emulator และ port ว่าง
// security headers ที่ firebase.json กำหนด แสดงเป็น INFO เท่านั้น ไม่ทำให้ exit 1
// หมายเหตุ: Hosting Emulator ไม่ส่ง headers ตาม firebase.json (ข้อจำกัดของเครื่องมือ ยังไม่ยืนยันสาเหตุ) ต้องตรวจ header บน Hosting จริงหลัง deploy

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const indexFile = path.join(repoRoot, 'dist', 'guild-seed-finder', 'browser', 'index.html');
const PROJECT_ID = 'burapa-ed6dd';
const DEFAULT_BASE = 'http://127.0.0.1:5000';
const READY_TIMEOUT_MS = 120_000;
const FETCH_TIMEOUT_MS = 15_000;
const DEEP_ROUTE = '/some/deep/route-that-does-not-exist';

const REQUIRED_HEADERS = [
  { name: 'x-content-type-options', ok: (v) => v === 'nosniff', want: 'nosniff' },
  { name: 'x-frame-options', ok: (v) => v === 'DENY', want: 'DENY' },
  { name: 'referrer-policy', ok: (v) => v === 'strict-origin-when-cross-origin', want: 'strict-origin-when-cross-origin' },
  { name: 'permissions-policy', ok: (v) => v !== null && v.includes('camera=()'), want: 'มี camera=()' },
];

let passCount = 0;
let failCount = 0;

function record(id, ok, text) {
  if (ok) {
    passCount += 1;
    console.log(`PASS ${id} ${text}`);
  } else {
    failCount += 1;
    console.log(`FAIL ${id} ${text}`);
  }
}

function stripAnsi(s) {
  return s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
}

// หา origin ของ hosting emulator จากบรรทัดที่มีคำว่า hosting และมี URL
function findHostingBase(text) {
  for (const line of stripAnsi(text).split(/\r?\n/)) {
    if (!/hosting/i.test(line)) continue;
    const m = line.match(/https?:\/\/[^\s]+/i);
    if (!m) continue;
    try {
      return new URL(m[0].replace(/[.,;)]+$/, '')).origin;
    } catch (error) {
      console.debug('Ignoring an invalid emulator URL', error instanceof Error ? error.name : typeof error);
      // URL ไม่ถูกรูปแบบ ลองบรรทัดถัดไป
    }
  }
  return null;
}

async function get(url) {
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  const body = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, body };
}

// แสดงค่า header ที่ emulator ส่งจริงเทียบกับค่าที่ firebase.json กำหนด เป็น INFO ไม่นับ PASS/FAIL
function printHeaderInfo(label, headers) {
  console.log(`INFO ตรวจ header ของ ${label}`);
  for (const h of REQUIRED_HEADERS) {
    const value = headers.get(h.name);
    console.log(`INFO header ${h.name}: expected ${h.want}, emulator sent ${value === null ? 'ไม่มี' : value}`);
  }
}

function isPortOpen(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(1500);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function waitForPortClosed(host, port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!(await isPortOpen(host, port))) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function killTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    // taskkill /T ปิดทั้ง tree (cmd -> npx -> node -> firebase) ถ้า process ตายไปแล้วคำสั่งจะตอบ error เฉย ๆ
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } else {
    child.kill('SIGTERM');
  }
}

function tail(text, lines = 40) {
  return stripAnsi(text).split(/\r?\n/).slice(-lines).join('\n');
}

async function main() {
  if (!existsSync(indexFile)) {
    console.error('FAIL ไม่พบไฟล์ dist/guild-seed-finder/browser/index.html');
    console.error('ให้รันคำสั่งนี้ก่อน: npx ng build --configuration production');
    console.error('แล้วค่อยรัน npm run test:hosting-emulator อีกครั้ง');
    process.exitCode = 1;
    return;
  }

  const child = spawn(
    `npx --yes firebase-tools emulators:start --only hosting --project ${PROJECT_ID}`,
    { cwd: repoRoot, shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let output = '';
  let exited = false;
  let exitCode = null;
  child.stdout.on('data', (d) => { output += d.toString(); });
  child.stderr.on('data', (d) => { output += d.toString(); });
  child.on('exit', (code) => { exited = true; exitCode = code; });
  child.on('error', (err) => { output += `\n[spawn error] ${err.message}`; exited = true; });

  let base = null;
  let host = '127.0.0.1';
  let port = 5000;

  try {
    // รอให้ hosting emulator ตอบ HTTP
    const deadline = Date.now() + READY_TIMEOUT_MS;
    let ready = false;
    while (Date.now() < deadline) {
      if (exited) {
        throw new Error(`firebase emulator ปิดตัวก่อนพร้อมใช้งาน (exit code ${exitCode})\n--- ท้าย output ---\n${tail(output)}`);
      }
      base = findHostingBase(output) ?? DEFAULT_BASE;
      try {
        const probe = await get(`${base}/`);
        if (probe.status === 200) {
          ready = true;
          break;
        }
      } catch (error) {
        console.debug('Hosting emulator is not ready', error instanceof Error ? error.name : typeof error);
        // ยังไม่พร้อม ลองใหม่
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (!ready) {
      throw new Error(`hosting emulator ไม่ตอบ HTTP ภายใน ${READY_TIMEOUT_MS / 1000} วินาที\n--- ท้าย output ---\n${tail(output)}`);
    }

    const parsed = new URL(base);
    host = parsed.hostname;
    port = Number(parsed.port || 80);
    console.log(`hosting emulator ตอบที่ ${base} (port ${port})`);

    // (a) GET /
    let root = null;
    try {
      root = await get(`${base}/`);
      const text = root.body.toString('utf8');
      record('(a)', root.status === 200 && text.includes('<app-root'),
        `GET / ตอบ ${root.status} ${text.includes('<app-root') ? 'และมี <app-root' : 'แต่ไม่พบ <app-root ใน body'}`);
    } catch (err) {
      record('(a)', false, `GET / ล้มเหลว: ${err.message}`);
    }

    // (b) SPA rewrite: deep route ต้องได้ body เหมือน / ทุก byte
    let deep = null;
    try {
      deep = await get(`${base}${DEEP_ROUTE}`);
      const same = root !== null && deep.body.length === root.body.length && Buffer.compare(deep.body, root.body) === 0;
      record('(b)', deep.status === 200 && same,
        `GET ${DEEP_ROUTE} ตอบ ${deep.status} ${same ? 'และ body เหมือน GET / ทุก byte (SPA rewrite ทำงาน)' : 'แต่ body ไม่เหมือน GET /'}`);
    } catch (err) {
      record('(b)', false, `GET ${DEEP_ROUTE} ล้มเหลว: ${err.message}`);
    }

    // security headers บน GET / และ deep route: INFO เท่านั้น (ดูหมายเหตุบนสุดของไฟล์)
    if (root) printHeaderInfo('GET /', root.headers);
    if (deep) printHeaderInfo(`GET ${DEEP_ROUTE}`, deep.headers);

    // (e) ไฟล์ JS ที่ hashed ซึ่ง index.html อ้างถึง
    if (root) {
      const match = root.body.toString('utf8').match(/<script[^>]*\bsrc="([^"]+\.js)"/i);
      if (!match) {
        record('(e)', false, 'ไม่พบ <script src="...js"> ใน index.html');
      } else {
        const jsUrl = new URL(match[1], `${base}/`).href;
        try {
          const js = await get(jsUrl);
          const type = js.headers.get('content-type') ?? '';
          const typeOk = /javascript/i.test(type);
          const ok = js.status === 200 && typeOk;
          const detail = [
            `GET ${match[1]} ตอบ ${js.status}`,
            `content-type ${typeOk ? 'เป็น javascript' : `ไม่ใช่ javascript ("${type}")`}`,
          ].join(', ');
          record('(e)', ok, detail);
          printHeaderInfo(`GET ${match[1]}`, js.headers);
        } catch (err) {
          record('(e)', false, `GET ${match[1]} ล้มเหลว: ${err.message}`);
        }
      }
    } else {
      record('(e)', false, 'GET / ไม่มี index.html ให้หา script ที่อ้างถึง');
    }
  } catch (err) {
    record('(setup)', false, err.message);
  } finally {
    // ปิดเฉพาะ process tree ที่สคริปต์นี้เปิดเอง
    killTree(child);
    const closed = await waitForPortClosed(host, port, 10_000);
    record('(f)', closed, closed
      ? `ปิด emulator แล้ว และ port ${port} ว่าง`
      : `port ${port} ยังถูกใช้อยู่หลังปิด emulator`);
  }

  console.log(`สรุป: PASS ${passCount}, FAIL ${failCount}`);
  console.log('หมายเหตุ: Hosting Emulator ไม่ส่ง headers ตาม firebase.json (ข้อจำกัดของเครื่องมือ ยังไม่ยืนยันสาเหตุ) ต้องตรวจ header บน Hosting จริงหลัง deploy');
  process.exitCode = failCount === 0 ? 0 : 1;
}

main().catch((err) => {
  console.error(`FAIL ${err.message}`);
  process.exitCode = 1;
});
