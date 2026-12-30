// DeskDive UI backend: tiny stdlib-only Node server.
// - Serves the built React app from dist/ (production mode)
// - Proxies a small, fixed set of DeskDive CLI operations over JSON
// Binds 127.0.0.1 only. All DeskDive spawns use argv arrays (no shell);
// typed prompts go over stdin, never argv, so prompt text cannot inject flags.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist');
const HOST = process.env.DESKDIVE_UI_HOST || '127.0.0.1';
const PORT = Number(process.env.DESKDIVE_UI_PORT || 8787);

const CANDIDATES = [
  process.env.DESKDIVE_EXE,
  path.join(process.env.LOCALAPPDATA || '', 'DeskDive', 'bin', 'deskdive.exe'),
  'deskdive.exe',
  'deskdive',
].filter(Boolean);
const DESKDIVE = CANDIDATES.find((c) => !c.includes('\\') || existsSync(c)) || 'deskdive.exe';

const PROMPT_TIMEOUT_MS = 180_000;
const CLI_TIMEOUT_MS = 45_000;
const MAX_BODY = 64 * 1024;
const MAX_PROMPT = 4000;

function runCli(args, { timeoutMs = CLI_TIMEOUT_MS, input = null } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (code) => {
      if (settled) return;
      settled = true;
      resolve({ code, stdout, stderr, ms: Date.now() - started });
    };
    let child;
    try {
      child = spawn(DESKDIVE, args, { windowsHide: true });
    } catch (e) {
      resolve({ code: -1, stdout: '', stderr: String(e), ms: 0 });
      return;
    }
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      finish(-2);
    }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); stderr += String(e); finish(-1); });
    child.on('close', (code) => { clearTimeout(timer); finish(code ?? -1); });
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    if (input !== null) {
      child.stdin.on('error', () => {});
      child.stdin.write(input);
      child.stdin.end();
    }
  });
}

// One-shot prompt via --prompt (proven): DeskDive answers on stdout, returns
// to Ready on stderr, then waits on stdin forever. We watch for the answer +
// second Ready, then send quit and close stdin so it exits cleanly.
let activePrompt = null; // { child } while a prompt runs — enables /api/prompt/cancel
function runPrompt(prompt, timeoutMs = PROMPT_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = '';
    let stderr = '';
    let settled = false;
    let quitSent = false;
    const child = spawn(DESKDIVE, ['run', '--text-only', '--prompt', prompt], { windowsHide: true });
    activePrompt = { child };
    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (activePrompt && activePrompt.child === child) activePrompt = null;
      resolve({ code, stdout, stderr, ms: Date.now() - started });
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      finish(-2);
    }, timeoutMs);
    child.on('error', (e) => { stderr += String(e); finish(-1); });
    child.on('close', (code) => finish(code ?? -1));
    child.stdin.on('error', () => {});
    const maybeQuit = () => {
      if (quitSent) return;
      const readyCount = (stderr.match(/(^|\n)Ready(\r?\n|$)/g) || []).length;
      const failed = /command_failed|Action blocked|returned http/i.test(stderr);
      if ((stdout.trim() && readyCount >= 2) || failed) {
        quitSent = true;
        try { child.stdin.write('quit\n'); child.stdin.end(); } catch {}
      }
    };
    child.stdout.on('data', (d) => { stdout += d.toString(); maybeQuit(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); maybeQuit(); });
  });
}

function tryJson(text) {
  const t = (text || '').trim();
  try { return JSON.parse(t); } catch {}
  // CLI may print a banner line before JSON; take the last JSON-looking line.
  const lines = t.split(/\r?\n/).filter((l) => l.trim().startsWith('{'));
  for (let i = lines.length - 1; i >= 0; i--) {
    try { return JSON.parse(lines[i]); } catch {}
  }
  return null;
}

/* ---------------- Settings writes ----------------
   Providers/routes go through DeskDive's own CLI (it validates + persists).
   Scalar groups (control/ui/recording/memory/watch) have no CLI editor, so
   those keys are patched in deskdive.toml directly, after a timestamped
   backup, via a strict per-key allowlist with typed values. */

const CONFIG_PATH = path.join(process.env.USERPROFILE || '', '.config', 'deskdive', 'deskdive.toml');

const RE_NAME = /^[A-Za-z0-9._-]{1,64}$/;
const RE_URL = /^https?:\/\/[^\s"'<>]+$/;
const RE_TOKEN = /^[A-Za-z0-9._/-]{1,200}$/;

function strField(body, key, { max = 300, pattern = null, allowEmpty = false } = {}) {
  const v = body[key];
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim();
  if (!s) return allowEmpty ? '' : undefined;
  if (s.length > max) throw new Error(`${key} is too long`);
  if (pattern && !pattern.test(s)) throw new Error(`${key} has invalid characters`);
  return s;
}
function boolField(body, key) {
  const v = body[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'boolean') throw new Error(`${key} must be true/false`);
  return v;
}
function intField(body, key, { min = null, max = null } = {}) {
  const v = body[key];
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  if (!Number.isInteger(n)) throw new Error(`${key} must be a whole number`);
  if (min !== null && n < min) throw new Error(`${key} must be at least ${min}`);
  if (max !== null && n > max) throw new Error(`${key} must be at most ${max}`);
  return n;
}
function enumField(body, key, values) {
  const v = body[key];
  if (v === undefined || v === null || v === '') return undefined;
  const s = String(v);
  if (!values.includes(s)) throw new Error(`${key} must be one of: ${values.join(', ')}`);
  return s;
}
function listField(body, key) {
  const v = body[key];
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v)) throw new Error(`${key} must be a list`);
  return v.map((x) => {
    const s = String(x).trim().slice(0, 120);
    if (!s) throw new Error(`${key} contains an empty entry`);
    return s;
  }).slice(0, 50);
}

function providerArgs(action, body) {
  const name = strField(body, 'name', { pattern: RE_NAME });
  if (!name) throw new Error('provider name is required');
  if (action === 'remove') return ['--json', 'provider', 'remove', name];
  const args = ['--json', 'provider', action, name];
  const kind = strField(body, 'kind', { pattern: RE_TOKEN });
  const endpoint = strField(body, 'endpoint', { pattern: RE_URL, max: 400 });
  const model = strField(body, 'model', { pattern: RE_TOKEN });
  const apiKeyEnv = strField(body, 'api_key_env', { pattern: /^[A-Z_][A-Z0-9_]*$/, max: 64 });
  const credentialName = strField(body, 'credential_name', { pattern: RE_TOKEN });
  const rename = action === 'edit' ? strField(body, 'rename', { pattern: RE_NAME }) : undefined;
  if (action === 'add') {
    if (!kind) throw new Error('kind is required for a new provider');
    if (!endpoint) throw new Error('endpoint is required for a new provider');
    if (!model) throw new Error('model is required for a new provider');
  }
  if (rename) args.push('--rename', rename);
  if (kind) args.push('--kind', kind);
  if (endpoint) args.push('--endpoint', endpoint);
  if (model) args.push('--model', model);
  if (apiKeyEnv) args.push('--api-key-env', apiKeyEnv);
  if (credentialName) args.push('--credential-name', credentialName);
  return args;
}

function routeArgs(body) {
  const role = enumField(body, 'role', ['speech', 'brain', 'decide', 'motor', 'verify']);
  const provider = strField(body, 'provider', { pattern: RE_NAME });
  const model = strField(body, 'model', { pattern: RE_TOKEN });
  if (!role) throw new Error('role is required');
  if (!provider) throw new Error('provider is required');
  const args = ['--json', 'provider', 'route', role, provider];
  if (model) args.push('--model', model);
  return args;
}

// Editable scalar keys per TOML section: [key, kind, opts?]
const SCALAR_SCHEMA = {
  control: [
    ['execution_mode', 'enum', ['standard', 'reduced', 'unattended']],
    ['pacing', 'enum', ['standard', 'careful', 'fast']],
    ['wake_enabled', 'bool'],
    ['wake_words', 'list'],
    ['min_silence_ms', 'int', { min: 100, max: 10000 }],
    ['min_speech_ms', 'int', { min: 50, max: 5000 }],
    ['early_asr_ms', 'int', { min: 0, max: 2000 }],
    ['action_block_enabled', 'bool'],
    ['interrupt_on_external_input', 'bool'],
    ['conversational_pointing', 'bool'],
    ['unknown_text_focus', 'enum', ['block', 'allow']],
    ['model_timeout_secs', 'int', { min: 5, max: 900 }],
  ],
  ui: [
    ['locale', 'str', { max: 16 }],
    ['hud_anchor', 'enum', ['top-right', 'top-left', 'bottom-right', 'bottom-left']],
    ['hud_style', 'enum', ['pill', 'compact', 'full']],
    ['voice_transcript', 'bool'],
    ['motion_trail', 'bool'],
    ['native_ocr', 'bool'],
    ['share_annotations', 'bool'],
  ],
  recording: [
    ['include_hud', 'bool'],
    ['max_disk_mb', 'int', { min: 10, max: 100000 }],
  ],
  memory: [
    ['enabled', 'bool'],
    ['profile', 'str', { max: 64, pattern: RE_NAME }],
  ],
  watch: [
    ['enabled', 'bool'],
    ['allow_remote', 'bool'],
    ['interval_ms', 'int', { min: 250, max: 60000 }],
  ],
};

function tomlValue(v) {
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return '[' + v.map((s) => JSON.stringify(s)).join(', ') + ']';
  return JSON.stringify(String(v));
}

// Patch allowlisted keys inside their [section] in deskdive.toml.
// Preserves everything else byte-for-byte; missing section/key lines are appended.
function patchTomlSection(text, section, values) {
  const lines = text.split(/\r?\n/);
  const headerRe = new RegExp(`^\\s*\\[\\s*${section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\]\\s*$`);
  let start = -1;
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    if (headerRe.test(lines[i])) { start = i; continue; }
    if (start >= 0 && /^\s*\[/.test(lines[i])) { end = i; break; }
  }
  const keyLine = (k) => new RegExp(`^\\s*${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=`);
  if (start < 0) {
    const block = ['', `[${section}]`, ...Object.entries(values).map(([k, v]) => `${k} = ${tomlValue(v)}`), ''];
    return [...lines, ...block].join('\n');
  }
  const pending = { ...values };
  for (let i = start + 1; i < end; i++) {
    for (const k of Object.keys(pending)) {
      if (keyLine(k).test(lines[i])) {
        lines[i] = `${k} = ${tomlValue(pending[k])}`;
        delete pending[k];
      }
    }
  }
  const additions = Object.entries(pending).map(([k, v]) => `${k} = ${tomlValue(v)}`);
  if (additions.length) lines.splice(end, 0, ...additions);
  return lines.join('\n');
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function applyScalars(body) {
  const section = String(body.section || '');
  const schema = SCALAR_SCHEMA[section];
  if (!schema) throw new Error('unknown settings section');
  const values = {};
  for (const [key, kind, opts] of schema) {
    let v;
    if (kind === 'bool') v = boolField(body.values || {}, key);
    else if (kind === 'int') v = intField(body.values || {}, key, opts || {});
    else if (kind === 'enum') v = enumField(body.values || {}, key, opts);
    else if (kind === 'list') v = listField(body.values || {}, key);
    else v = strField(body.values || {}, key, opts || {});
    if (v !== undefined) values[key] = v;
  }
  if (!Object.keys(values).length) throw new Error('no editable values supplied');
  if (!existsSync(CONFIG_PATH)) throw new Error(`config file not found: ${CONFIG_PATH}`);
  const before = readFileSync(CONFIG_PATH, 'utf8');
  const backup = `${CONFIG_PATH}.bak-${stamp()}`;
  copyFileSync(CONFIG_PATH, backup);
  const after = patchTomlSection(before, section, values);
  writeFileSync(CONFIG_PATH, after.endsWith('\n') ? after : after + '\n', 'utf8');
  // Validate with DeskDive itself; roll back on failure.
  const check = await runCli(['--json', 'config', 'show'], { timeoutMs: 30_000 });
  if (check.code !== 0) {
    copyFileSync(backup, CONFIG_PATH);
    throw new Error(`DeskDive rejected the edit (rolled back): ${(check.stderr || check.stdout || '').trim().slice(-600)}`);
  }
  return { section, values, backup: path.basename(backup) };
}

// Persistent voice session (deskdive run, mic enabled).
let voice = { proc: null, pid: null, startedAt: null, buffer: '' };
function voiceAppend(chunk) {
  voice.buffer = (voice.buffer + chunk.toString()).slice(-60_000);
}
function startVoice() {
  if (voice.proc && !voice.proc.killed && voice.proc.exitCode === null) {
    return { running: true, pid: voice.pid, startedAt: voice.startedAt };
  }
  voice.buffer = '';
  const proc = spawn(DESKDIVE, ['run'], { windowsHide: true });
  voice = { proc, pid: proc.pid ?? null, startedAt: new Date().toISOString(), buffer: '' };
  proc.stdout.on('data', voiceAppend);
  proc.stderr.on('data', voiceAppend);
  proc.stdin.on('error', () => {});
  proc.on('close', (code) => {
    voiceAppend(`\n[voice session exited code=${code}]\n`);
    if (voice.proc === proc) voice.proc = null;
  });
  return { running: true, pid: voice.pid, startedAt: voice.startedAt };
}
async function stopVoice() {
  const proc = voice.proc;
  if (!proc || proc.exitCode !== null) return { running: false };
  try { proc.stdin.write('quit\n'); } catch {}
  await new Promise((r) => setTimeout(r, 3000));
  if (proc.exitCode === null) {
    try { proc.kill('SIGKILL'); } catch {}
  }
  voice.proc = null;
  return { running: false };
}

let doctorCache = { at: 0, value: null };

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (d) => {
      size += d.length;
      if (size > MAX_BODY) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString()));
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  let file = path.join(DIST, rel);
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) {
    file = path.join(DIST, 'index.html'); // SPA fallback
  }
  if (!existsSync(file)) {
    res.writeHead(503, { 'Content-Type': 'text/plain' });
    res.end('UI not built yet. Run: npm run build  (or use npm run dev for the Vite dev server)');
    return;
  }
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(readFileSync(file));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;

  if (!p.startsWith('/api/')) {
    if (req.method === 'GET') return serveStatic(req, res, p);
    res.writeHead(405); res.end(); return;
  }

  try {
    if (req.method === 'GET' && p === '/api/health') {
      const v = await runCli(['--version'], { timeoutMs: 10_000 });
      return sendJson(res, 200, {
        ok: v.code === 0,
        deskdive: (v.stdout || v.stderr).trim(),
        exe: DESKDIVE,
        node: process.version,
      });
    }

    if (req.method === 'GET' && p === '/api/status') {
      const r = await runCli(['--json', 'session', 'status']);
      return sendJson(res, 200, { exitCode: r.code, ms: r.ms, data: tryJson(r.stdout) ?? tryJson(r.stderr), raw: (r.stdout + r.stderr).trim().slice(0, 4000) });
    }

    if (req.method === 'GET' && p === '/api/config') {
      const r = await runCli(['--json', 'config', 'show']);
      return sendJson(res, 200, { exitCode: r.code, ms: r.ms, data: tryJson(r.stdout) ?? tryJson(r.stderr), raw: (r.stdout + r.stderr).trim().slice(0, 8000) });
    }

    if (req.method === 'GET' && p === '/api/doctor') {
      if (doctorCache.value && Date.now() - doctorCache.at < 60_000) {
        return sendJson(res, 200, { ...doctorCache.value, cached: true });
      }
      const r = await runCli(['doctor', '--json'], { timeoutMs: 120_000 });
      const value = { exitCode: r.code, ms: r.ms, data: tryJson(r.stdout) ?? tryJson(r.stderr), raw: (r.stdout + r.stderr).trim().slice(0, 8000) };
      doctorCache = { at: Date.now(), value };
      return sendJson(res, 200, value);
    }

    if (req.method === 'GET' && p === '/api/voice/status') {
      const running = !!(voice.proc && voice.proc.exitCode === null && !voice.proc.killed);
      return sendJson(res, 200, { running, pid: running ? voice.pid : null, startedAt: voice.startedAt, tail: voice.buffer.slice(-6000) });
    }

    if (req.method === 'POST' && p === '/api/provider-test') {
      const body = JSON.parse(await readBody(req) || '{}');
      const name = String(body.name || '');
      const role = String(body.role || '');
      if (!/^[A-Za-z0-9._-]{1,64}$/.test(name) || !['speech', 'brain', 'decide', 'motor', 'verify', ''].includes(role)) {
        return sendJson(res, 400, { error: 'invalid name/role' });
      }
      const args = ['--json', 'provider', 'test', name];
      if (role) args.push('--role', role);
      const r = await runCli(args, { timeoutMs: 60_000 });
      return sendJson(res, 200, { exitCode: r.code, ms: r.ms, data: tryJson(r.stdout) ?? tryJson(r.stderr), raw: (r.stdout + r.stderr).trim().slice(0, 2000) });
    }

    if (req.method === 'POST' && p === '/api/prompt') {
      const body = JSON.parse(await readBody(req) || '{}');
      const prompt = String(body.prompt || '').trim();
      if (!prompt) return sendJson(res, 400, { error: 'prompt is required' });
      if (prompt.length > MAX_PROMPT) return sendJson(res, 400, { error: `prompt too long (max ${MAX_PROMPT} chars)` });
      if (voice.proc && voice.proc.exitCode === null && !voice.proc.killed) {
        return sendJson(res, 409, { error: 'Voice session is running. Stop it before sending a typed prompt.' });
      }
      // One-shot: fresh --text-only session, prompt driven over stdin after
      // the Ready banner (see runPrompt). --text-only disables the mic for
      // this spawned process only; DeskDive's own voice is unaffected.
      const r = await runPrompt(prompt);
      return sendJson(res, 200, {
        exitCode: r.code,
        timedOut: r.code === -2,
        ms: r.ms,
        stdout: r.stdout.trim(),
        stderr: r.stderr.trim().slice(-4000),
      });
    }

    if (req.method === 'POST' && p === '/api/prompt/cancel') {
      await readBody(req).catch(() => '');
      let cancelled = false;
      if (activePrompt && activePrompt.child && activePrompt.child.exitCode === null) {
        try { activePrompt.child.kill('SIGKILL'); cancelled = true; } catch {}
      }
      return sendJson(res, 200, { cancelled });
    }

    if (req.method === 'POST' && p === '/api/settings/scalars') {
      const body = JSON.parse(await readBody(req) || '{}');
      try {
        return sendJson(res, 200, await applyScalars(body));
      } catch (e) {
        return sendJson(res, 400, { error: String(e && e.message ? e.message : e) });
      }
    }

    if (req.method === 'POST' && p === '/api/settings/provider') {
      const body = JSON.parse(await readBody(req) || '{}');
      const action = String(body.action || '');
      if (!['add', 'edit', 'remove'].includes(action)) {
        return sendJson(res, 400, { error: 'action must be add, edit, or remove' });
      }
      let args;
      try { args = providerArgs(action, body); }
      catch (e) { return sendJson(res, 400, { error: String(e && e.message ? e.message : e) }); }
      const r = await runCli(args);
      return sendJson(res, 200, {
        ok: r.code === 0,
        exitCode: r.code,
        data: tryJson(r.stdout) ?? tryJson(r.stderr),
        message: (r.stdout + r.stderr).trim().slice(-1200),
      });
    }

    if (req.method === 'POST' && p === '/api/settings/route') {
      const body = JSON.parse(await readBody(req) || '{}');
      let args;
      try { args = routeArgs(body); }
      catch (e) { return sendJson(res, 400, { error: String(e && e.message ? e.message : e) }); }
      const r = await runCli(args);
      return sendJson(res, 200, {
        ok: r.code === 0,
        exitCode: r.code,
        data: tryJson(r.stdout) ?? tryJson(r.stderr),
        message: (r.stdout + r.stderr).trim().slice(-1200),
      });
    }

    if (req.method === 'POST' && p === '/api/voice/start') {
      await readBody(req).catch(() => '');
      return sendJson(res, 200, startVoice());
    }

    if (req.method === 'POST' && p === '/api/voice/stop') {
      await readBody(req).catch(() => '');
      return sendJson(res, 200, await stopVoice());
    }

    return sendJson(res, 404, { error: 'unknown api route' });
  } catch (e) {
    return sendJson(res, 500, { error: String(e && e.message ? e.message : e) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`DeskDive UI at http://${HOST}:${PORT}  (deskdive: ${DESKDIVE})`);
});
