// ทดสอบ autopush.js: node .claude/hooks/autopush.test.js  (ต้องผ่านทุกข้อ)
'use strict';
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const HOOK = path.join(__dirname, 'autopush.js');
const { isSecret } = require(HOOK);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('✅ ' + m); } else { fail++; console.log('❌ ' + m); } };
const g = (dir, ...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const hook = (dir, env = {}) => spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ cwd: dir }), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: dir, AUTOPUSH: '', ...env } });

// 1) ตัวกรองไฟล์ลับ
for (const f of ['.env', 'a/.env.local', 'key.pem', 'firmware/secrets.h', 'service-account-x.json', '.claude/settings.local.json', 'credentials.json'])
  ok(isSecret(f), 'ห้ามขึ้น: ' + f);
for (const f of ['index.html', 'config.js', 'HANDOFF.md', 'firmware/src/main.cpp', '.claude/settings.json'])
  ok(!isSecret(f), 'ขึ้นได้: ' + f);

// 2) ทดสอบจริงกับ repo ชั่วคราว + remote แบบ bare
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'autopush-'));
const bare = path.join(T, 'remote.git'), A = path.join(T, 'pcA'), B = path.join(T, 'pcB');
try {
  g(T, 'init', '-q', '--bare', '-b', 'main', bare);
  for (const d of [A]) { g(T, 'clone', '-q', bare, d); g(d, 'config', 'user.email', 't@t'); g(d, 'config', 'user.name', 't'); g(d, 'symbolic-ref', 'HEAD', 'refs/heads/main'); }
  fs.writeFileSync(path.join(A, 'a.txt'), '1'); let r = hook(A);
  ok(/อัปขึ้น GitHub แล้ว 1 ไฟล์/.test(r.stdout) && r.status === 0, 'มีไฟล์ใหม่ → commit + push');
  ok(g(bare, 'log', '--oneline', 'main').split('\n').length === 1, 'remote ได้ commit');
  r = hook(A); ok(r.stdout === '' && r.status === 0, 'ไม่มีอะไรเปลี่ยน → เงียบ ไม่ commit');
  // เครื่อง B แก้แล้ว push ก่อน → เครื่อง A ต้อง pull --rebase ได้เอง
  g(T, 'clone', '-q', bare, B); g(B, 'config', 'user.email', 't@t'); g(B, 'config', 'user.name', 't');
  fs.writeFileSync(path.join(B, 'b.txt'), '2'); hook(B);
  fs.writeFileSync(path.join(A, 'HANDOFF.md'), 'x'); r = hook(A);
  ok(/อัปขึ้น GitHub แล้ว/.test(r.stdout) && g(bare, 'log', '--oneline', 'main').split('\n').length === 3, 'สองเครื่องสลับกันแก้ → รวมกันได้');
  fs.writeFileSync(path.join(A, '.env'), 'SECRET=1'); r = hook(A);
  ok(/ไม่อัปขึ้น GitHub/.test(r.stdout) && r.status === 0 && g(A, 'status', '--porcelain').includes('.env'), 'มีไฟล์ .env → ไม่ commit ไม่ push');
  fs.rmSync(path.join(A, '.env'));
  fs.writeFileSync(path.join(A, 'c.txt'), '3'); r = hook(A, { AUTOPUSH: '0' });
  ok(r.stdout === '' && g(A, 'status', '--porcelain').includes('c.txt'), 'AUTOPUSH=0 → ปิดการอัปอัตโนมัติ');
  r = spawnSync(process.execPath, [HOOK], { input: '{}', encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: T, AUTOPUSH: '' } });
  ok(r.status === 0 && r.stdout === '', 'โฟลเดอร์ที่ไม่ใช่ git → ไม่ทำอะไร ไม่ล้ม');
} finally { fs.rmSync(T, { recursive: true, force: true }); }
console.log(`\nผ่าน ${pass} · ไม่ผ่าน ${fail}`); process.exit(fail ? 1 : 0);
