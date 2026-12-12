#!/usr/bin/env node
// Stop hook: เมื่อ Claude จบงานแต่ละรอบ ถ้ามีไฟล์เปลี่ยน → commit + push ขึ้น GitHub ทันที
// ทำให้ทำงานต่อจากคอมเครื่องไหนก็ได้ (โค้ด, CLAUDE.md, HANDOFF.md, docs/ ไปด้วยกันหมด)
// ไม่มีวันทำให้รอบทำงานล้ม: มีปัญหาอะไรก็แค่แจ้งเตือน แล้ว exit 0
// ปิดชั่วคราวได้: ตั้งตัวแปร AUTOPUSH=0 ก่อนเปิด Claude Code
'use strict';
const { execFileSync } = require('child_process');

// ไฟล์ที่ห้ามขึ้น GitHub เด็ดขาด (รหัส คีย์ ใบรับรอง ไฟล์ตั้งค่าลับ)
const SECRET = [
  /(^|\/)\.env(\.|$)/i, /\.(pem|key|p12|pfx|jks|keystore)$/i, /(^|\/)id_(rsa|ed25519|ecdsa)/i,
  /(^|\/)secrets?\.(json|ya?ml|h|txt)$/i, /(^|\/)credentials?(\.json)?$/i,
  /service-?account.*\.json$/i, /firebase-adminsdk.*\.json$/i,
  /(^|\/)\.claude\/settings\.local\.json$/i, /(^|\/)firmware\/.*secrets?\.h$/i
];
const isSecret = f => SECRET.some(r => r.test(f.replace(/\\/g, '/')));

function run(dir, ...args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }).trim();
}
function say(msg) { process.stdout.write(JSON.stringify({ systemMessage: msg }) + '\n'); }

function main(dir) {
  if (process.env.AUTOPUSH === '0') return { st: 'off' };
  try { run(dir, 'rev-parse', '--is-inside-work-tree'); } catch { return { st: 'not-git' }; }
  const changed = run(dir, 'status', '--porcelain', '--untracked-files=all');
  if (!changed) return { st: 'clean' };
  const files = changed.split('\n').map(l => l.slice(3).replace(/^"|"$/g, '').split(' -> ').pop());
  const bad = files.filter(isSecret);
  if (bad.length) return { st: 'secret', bad };
  run(dir, 'add', '-A');
  const staged = run(dir, 'diff', '--cached', '--name-only').split('\n').filter(Boolean);
  if (!staged.length) return { st: 'clean' };
  const d = new Date(), pad = n => String(n).padStart(2, '0');
  const when = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const head = staged.slice(0, 6).join(', ') + (staged.length > 6 ? ` และอีก ${staged.length - 6} ไฟล์` : '');
  run(dir, 'commit', '-q', '-m', `อัปเดตอัตโนมัติ ${when}: ${head}`, '-m', `เครื่อง: ${require('os').hostname()}\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`);
  let remote = '';
  try { remote = run(dir, 'remote'); } catch {}
  if (!remote) return { st: 'committed-no-remote', n: staged.length };
  const br = run(dir, 'rev-parse', '--abbrev-ref', 'HEAD');
  // repo ว่าง/branch ใหม่: ยังไม่มีอะไรให้ดึง ข้ามไป push เลย
  const hasRemote = !!run(dir, 'ls-remote', '--heads', 'origin', br);
  if (hasRemote) try { run(dir, 'pull', '--rebase', '--autostash', '-q', 'origin', br); } catch (e) {
    try { run(dir, 'rebase', '--abort'); } catch {}
    return { st: 'pull-failed', n: staged.length, err: String(e.stderr || e.message).split('\n')[0] };
  }
  try { run(dir, 'push', '-q', '-u', 'origin', br); } catch (e) {
    return { st: 'push-failed', n: staged.length, err: String(e.stderr || e.message).split('\n')[0] };
  }
  return { st: 'pushed', n: staged.length, br };
}

if (require.main === module) {
  let input = '';
  process.stdin.on('data', c => input += c);
  process.stdin.on('end', () => {
    let dir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
    try { const j = JSON.parse(input || '{}'); if (j.cwd && !process.env.CLAUDE_PROJECT_DIR) dir = j.cwd; } catch {}
    let r;
    try { r = main(dir); } catch (e) { r = { st: 'error', err: String(e.stderr || e.message).split('\n')[0] }; }
    const M = {
      pushed: () => `☁️ อัปขึ้น GitHub แล้ว ${r.n} ไฟล์ (${r.br})`,
      secret: () => `⛔ ไม่อัปขึ้น GitHub: พบไฟล์ลับ ${r.bad.join(', ')} — ใส่ไว้ใน .gitignore ก่อน`,
      'pull-failed': () => `⚠️ commit แล้วแต่ดึงของเครื่องอื่นมารวมไม่ได้ (${r.err}) — แก้ไฟล์ชนกันก่อนแล้ว push เอง`,
      'push-failed': () => `⚠️ commit แล้วแต่ push ไม่ได้ (${r.err}) — เช็กเน็ต/ล็อกอิน GitHub`,
      'committed-no-remote': () => `ℹ️ commit แล้ว ${r.n} ไฟล์ แต่ยังไม่ได้ผูก GitHub`,
      error: () => `⚠️ อัปขึ้น GitHub อัตโนมัติไม่สำเร็จ: ${r.err}`
    };
    if (M[r.st]) say(M[r.st]());
    process.exit(0);
  });
}
module.exports = { main, isSecret };
