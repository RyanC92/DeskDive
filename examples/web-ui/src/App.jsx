import { useCallback, useEffect, useRef, useState } from 'react';

const EXAMPLES = [
  'describe what is on this screen',
  'what is in the active window right now?',
  'summarize what you see, briefly',
];

/* Inline SVG icons (Lucide-style, stroke) — decorative, aria-hidden; text label carries meaning. */
const I = {
  chat: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" /></svg>),
  monitor: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8" /><path d="M12 17v4" /></svg>),
  mic: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><path d="M12 19v3" /></svg>),
  plug: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22v-5" /><path d="M9 8V2" /><path d="M15 8V2" /><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" /></svg>),
  steth: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 2v2" /><path d="M5 2v2" /><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 1 4 0v4a6 6 0 0 0 12 0V5a2 2 0 0 1-2-2h-1" /><path d="M8 15a6 6 0 0 0 12 0v-3" /><circle cx="20" cy="10" r="2" /></svg>),
  sliders: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 21v-7" /><path d="M4 10V3" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M20 21v-5" /><path d="M20 12V3" /><path d="M1 14h6" /><path d="M9 8h6" /><path d="M17 16h6" /></svg>),
};

const LEDE = {
  Chat: 'Type a command — DeskDive reads your screen and acts.',
  Session: 'What is running right now, and the settings it loaded.',
  Voice: 'Talk to DeskDive hands-free. Everything you say is transcribed below.',
  Providers: 'The models DeskDive can use, and a quick health check for each.',
  Doctor: 'DeskDive checks your PC, audio, and model setup.',
  Settings: 'Change how DeskDive behaves. Saves apply to the next session.',
};

const TABS = [
  { id: 'Chat', label: 'Chat', icon: I.chat },
  { id: 'Session', label: 'Session', icon: I.monitor },
  { id: 'Voice', label: 'Voice', icon: I.mic },
  { id: 'Providers', label: 'Providers', icon: I.plug },
  { id: 'Doctor', label: 'Doctor', icon: I.steth },
  { id: 'Settings', label: 'Settings', icon: I.sliders },
];

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* keep text */ }
  if (!res.ok) {
    const e = new Error((json && json.error) || text || `HTTP ${res.status}`);
    e.status = res.status; e.data = json;
    throw e;
  }
  return json;
}

function cleanAnswer(stdout) {
  if (!stdout) return '(no output)';
  let t = stdout.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
  const marker = 'Running\r\n';
  const idx = t.lastIndexOf(marker);
  if (idx >= 0) t = t.slice(idx + marker.length);
  else if (t.includes('Running\n')) t = t.slice(t.lastIndexOf('Running\n') + 'Running\n'.length);
  t = t.replace(/\r\nReady\s*$/g, '').replace(/\nquit\s*$/g, '').trim();
  return t || '(no answer text — see details)';
}

function Stat({ cls, children }) {
  return <span className={`stat ${cls || ''}`}>{cls !== 'none' && <span className="dot" aria-hidden="true" />}{children}</span>;
}

/* ---------------- Settings ---------------- */
function Toggle({ label, checked, onChange, disabled, hint }) {
  return (
    <label className="setrow">
      <span className="setlab">{label}{hint && <span className="sethint">{hint}</span>}</span>
      <input type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
    </label>
  );
}
function SelectField({ label, value, options, onChange, disabled, hint }) {
  return (
    <label className="setrow">
      <span className="setlab">{label}{hint && <span className="sethint">{hint}</span>}</span>
      <select value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}
function TextField({ label, value, onChange, disabled, hint, type = 'text', placeholder }) {
  return (
    <label className="setrow">
      <span className="setlab">{label}{hint && <span className="sethint">{hint}</span>}</span>
      <input type={type} value={value ?? ''} placeholder={placeholder} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-label={label} />
    </label>
  );
}

function SettingsPage({ config, loadConfig, voiceRunning }) {
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null); // {kind: 'ok'|'err', text}
  const [provDrafts, setProvDrafts] = useState({});
  const [newProv, setNewProv] = useState({ name: '', kind: '', endpoint: '', model: '', api_key_env: '', credential_name: '' });
  const [routeDraft, setRouteDraft] = useState({ role: 'brain', provider: '', model: '' });
  const [confirmRemove, setConfirmRemove] = useState(null);

  const data = config?.data || null;
  const providers = data?.providers || {};

  useEffect(() => {
    if (!data) return;
    setDrafts(structuredClone({
      control: data.control || {}, ui: data.ui || {}, recording: data.recording || {},
      memory: data.memory || {}, watch: data.watch || {},
    }));
    const pd = {};
    for (const [name, p] of Object.entries(providers)) {
      pd[name] = { rename: '', kind: p.kind || '', endpoint: p.endpoint || '', model: p.model || '', api_key_env: p.api_key_env || '', credential_name: p.credential_name || '' };
    }
    setProvDrafts(pd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  const sectionDirty = (s) => {
    if (!data?.[s] || !drafts[s]) return false;
    return JSON.stringify(drafts[s]) !== JSON.stringify(data[s]);
  };
  const setField = (s, k, v) => setDrafts((d) => ({ ...d, [s]: { ...d[s], [k]: v } }));

  const saveSection = async (s) => {
    setBusy(s); setMsg(null);
    try {
      const r = await api('/api/settings/scalars', { method: 'POST', body: JSON.stringify({ section: s, values: drafts[s] }) });
      setMsg({ kind: 'ok', text: `${s} saved (backup ${r.backup}). Restart DeskDive sessions to apply.` });
      await loadConfig();
    } catch (e) {
      setMsg({ kind: 'err', text: e.message });
    } finally { setBusy(''); }
  };

  const saveProvider = async (name) => {
    setBusy('prov:' + name); setMsg(null);
    const d = provDrafts[name] || {};
    const payload = { action: 'edit', name };
    for (const k of ['rename', 'kind', 'endpoint', 'model', 'api_key_env', 'credential_name']) {
      if (d[k]) payload[k] = d[k];
    }
    try {
      const r = await api('/api/settings/provider', { method: 'POST', body: JSON.stringify(payload) });
      if (!r.ok) throw new Error(r.message || 'DeskDive rejected the edit');
      setMsg({ kind: 'ok', text: `Provider ${name} updated.` });
      await loadConfig();
    } catch (e) { setMsg({ kind: 'err', text: e.message }); }
    finally { setBusy(''); }
  };

  const addProvider = async () => {
    setBusy('prov:new'); setMsg(null);
    try {
      const r = await api('/api/settings/provider', { method: 'POST', body: JSON.stringify({ action: 'add', ...newProv }) });
      if (!r.ok) throw new Error(r.message || 'DeskDive rejected the add');
      setMsg({ kind: 'ok', text: `Provider ${newProv.name} added.` });
      setNewProv({ name: '', kind: '', endpoint: '', model: '', api_key_env: '', credential_name: '' });
      await loadConfig();
    } catch (e) { setMsg({ kind: 'err', text: e.message }); }
    finally { setBusy(''); }
  };

  const removeProvider = async (name) => {
    setBusy('prov:rm:' + name); setMsg(null);
    try {
      const r = await api('/api/settings/provider', { method: 'POST', body: JSON.stringify({ action: 'remove', name }) });
      if (!r.ok) throw new Error(r.message || 'DeskDive rejected the removal');
      setMsg({ kind: 'ok', text: `Provider ${name} removed.` });
      setConfirmRemove(null);
      await loadConfig();
    } catch (e) { setMsg({ kind: 'err', text: e.message }); }
    finally { setBusy(''); }
  };

  const saveRoute = async () => {
    setBusy('route'); setMsg(null);
    try {
      const r = await api('/api/settings/route', { method: 'POST', body: JSON.stringify(routeDraft) });
      if (!r.ok) throw new Error(r.message || 'DeskDive rejected the route');
      setMsg({ kind: 'ok', text: `${routeDraft.role} now routes to ${routeDraft.provider}.` });
      await loadConfig();
    } catch (e) { setMsg({ kind: 'err', text: e.message }); }
    finally { setBusy(''); }
  };

  if (!data) {
    return (
      <section className="card" aria-label="Settings">
        <div className="muted">Loading settings…</div>
        <div style={{ marginTop: 10 }}><button onClick={loadConfig}>Reload</button></div>
      </section>
    );
  }

  const C = drafts.control || {};
  const U = drafts.ui || {};
  const R = drafts.recording || {};
  const M = drafts.memory || {};
  const W = drafts.watch || {};
  const routing = data.routing || {};
  const d = (s) => busy === s;

  const SectionHead = ({ s, title }) => (
    <div className="row">
      <h2 style={{ margin: 0 }}>{title}</h2>
      {sectionDirty(s) && <span className="pill warn">unsaved changes</span>}
      <div className="spacer" />
      <button onClick={() => saveSection(s)} disabled={!sectionDirty(s) || d(s)}>
        {d(s) ? 'Saving…' : 'Save'}
      </button>
    </div>
  );

  return (
    <>
      {msg && (
        <div className={`card ${msg.kind === 'err' ? 'errbox' : 'okbox'}`} role={msg.kind === 'err' ? 'alert' : 'status'} style={{ padding: '12px 16px' }}>
          {msg.text}
        </div>
      )}
      {voiceRunning && (
        <div className="card warnbox" role="status" style={{ padding: '12px 16px' }}>
          A voice session is running. Saved settings apply to the <b>next</b> session — stop and restart voice to use them.
        </div>
      )}

      <section className="card" aria-label="Control settings">
        <SectionHead s="control" title="Control" />
        <div className="setgrid">
          <SelectField label="Execution mode" hint="standard asks before acting; unattended never asks"
            value={C.execution_mode} options={['standard', 'reduced', 'unattended']} disabled={d('control')}
            onChange={(v) => setField('control', 'execution_mode', v)} />
          <SelectField label="Pacing" value={C.pacing} options={['standard', 'careful', 'fast']} disabled={d('control')}
            onChange={(v) => setField('control', 'pacing', v)} />
          <Toggle label="Wake mode" hint="wait for a wake word before listening" checked={C.wake_enabled} disabled={d('control')}
            onChange={(v) => setField('control', 'wake_enabled', v)} />
          <TextField label="Wake words (comma-separated)" hint="e.g. deskdive, computer"
            value={(C.wake_words || []).join(', ')} disabled={d('control') || !C.wake_enabled}
            onChange={(v) => setField('control', 'wake_words', v.split(',').map((x) => x.trim()).filter(Boolean))} />
          <TextField label="Silence before send (ms)" type="number" value={C.min_silence_ms} disabled={d('control')}
            onChange={(v) => setField('control', 'min_silence_ms', v === '' ? '' : Number(v))} />
          <TextField label="Minimum speech (ms)" type="number" value={C.min_speech_ms} disabled={d('control')}
            onChange={(v) => setField('control', 'min_speech_ms', v === '' ? '' : Number(v))} />
          <TextField label="Early ASR start (ms)" type="number" value={C.early_asr_ms} disabled={d('control')}
            onChange={(v) => setField('control', 'early_asr_ms', v === '' ? '' : Number(v))} />
          <Toggle label="Block actions when risky" hint="action blocklist enforcement" checked={C.action_block_enabled} disabled={d('control')}
            onChange={(v) => setField('control', 'action_block_enabled', v)} />
          <Toggle label="Stop when you type/click" hint="interrupt on external input" checked={C.interrupt_on_external_input} disabled={d('control')}
            onChange={(v) => setField('control', 'interrupt_on_external_input', v)} />
          <Toggle label="Conversational pointing" checked={C.conversational_pointing} disabled={d('control')}
            onChange={(v) => setField('control', 'conversational_pointing', v)} />
          <SelectField label="Unknown text focus" hint="what to do when text target is unclear" value={C.unknown_text_focus}
            options={['block', 'allow']} disabled={d('control')}
            onChange={(v) => setField('control', 'unknown_text_focus', v)} />
          <TextField label="Model timeout (sec, empty = default)" type="number" value={C.model_timeout_secs ?? ''} disabled={d('control')}
            onChange={(v) => setField('control', 'model_timeout_secs', v === '' ? null : Number(v))} />
        </div>
      </section>

      <section className="card" aria-label="Interface settings">
        <SectionHead s="ui" title="Interface" />
        <div className="setgrid">
          <TextField label="Language (locale)" value={U.locale} disabled={d('ui')}
            onChange={(v) => setField('ui', 'locale', v)} />
          <SelectField label="HUD corner" value={U.hud_anchor} options={['top-right', 'top-left', 'bottom-right', 'bottom-left']} disabled={d('ui')}
            onChange={(v) => setField('ui', 'hud_anchor', v)} />
          <SelectField label="HUD style" value={U.hud_style} options={['pill', 'compact', 'full']} disabled={d('ui')}
            onChange={(v) => setField('ui', 'hud_style', v)} />
          <Toggle label="Show voice transcript" checked={U.voice_transcript} disabled={d('ui')}
            onChange={(v) => setField('ui', 'voice_transcript', v)} />
          <Toggle label="Motion trail" checked={U.motion_trail} disabled={d('ui')}
            onChange={(v) => setField('ui', 'motion_trail', v)} />
          <Toggle label="Native OCR" checked={U.native_ocr} disabled={d('ui')}
            onChange={(v) => setField('ui', 'native_ocr', v)} />
          <Toggle label="Share annotations" checked={U.share_annotations} disabled={d('ui')}
            onChange={(v) => setField('ui', 'share_annotations', v)} />
        </div>
      </section>

      <section className="card" aria-label="Recording, memory and watch settings">
        <SectionHead s="recording" title="Recording" />
        <div className="setgrid">
          <Toggle label="Include HUD in recordings" checked={R.include_hud} disabled={d('recording')}
            onChange={(v) => setField('recording', 'include_hud', v)} />
          <TextField label="Max disk (MB, empty = unlimited)" type="number" value={R.max_disk_mb ?? ''} disabled={d('recording')}
            onChange={(v) => setField('recording', 'max_disk_mb', v === '' ? null : Number(v))} />
        </div>
        <div style={{ height: 18 }} />
        <SectionHead s="memory" title="Memory" />
        <div className="setgrid">
          <Toggle label="Remember this computer" hint="profile memory for future sessions" checked={M.enabled} disabled={d('memory')}
            onChange={(v) => setField('memory', 'enabled', v)} />
          <TextField label="Profile name" value={M.profile} disabled={d('memory')}
            onChange={(v) => setField('memory', 'profile', v)} />
        </div>
        <div style={{ height: 18 }} />
        <SectionHead s="watch" title="Watch" />
        <div className="setgrid">
          <Toggle label="Watch the screen" hint="periodic checks between commands" checked={W.enabled} disabled={d('watch')}
            onChange={(v) => setField('watch', 'enabled', v)} />
          <Toggle label="Allow remote watch" checked={W.allow_remote} disabled={d('watch')}
            onChange={(v) => setField('watch', 'allow_remote', v)} />
          <TextField label="Check every (ms)" type="number" value={W.interval_ms} disabled={d('watch')}
            onChange={(v) => setField('watch', 'interval_ms', v === '' ? '' : Number(v))} />
        </div>
      </section>

      <section className="card" aria-label="Provider settings">
        <h2>Providers</h2>
        <div className="hint" style={{ marginBottom: 12 }}>
          Saved through DeskDive itself, so invalid values are refused. API keys are never shown here — set them in DeskDive&apos;s credentials file.
        </div>
        {Object.keys(providers).length === 0 && <div className="muted">No providers configured.</div>}
        {Object.entries(providers).map(([name, p]) => {
          const pd = provDrafts[name] || {};
          const setP = (k, v) => setProvDrafts((s) => ({ ...s, [name]: { ...s[name], [k]: v } }));
          const pBusy = busy === 'prov:' + name;
          return (
            <div key={name} className="provblock">
              <div className="row">
                <strong>{name}</strong>
                <span className="mono muted">{p.kind} · {p.model}</span>
                <div className="spacer" />
                {confirmRemove === name ? (
                  <>
                    <span className="err">Remove {name}?</span>
                    <button className="danger small" disabled={pBusy} onClick={() => removeProvider(name)}>Yes, remove</button>
                    <button className="small" disabled={pBusy} onClick={() => setConfirmRemove(null)}>Keep</button>
                  </>
                ) : (
                  <>
                    <button className="small" disabled={pBusy} onClick={() => saveProvider(name)}>{pBusy ? 'Saving…' : 'Save provider'}</button>
                    <button className="danger small" disabled={pBusy} onClick={() => setConfirmRemove(name)}>Remove</button>
                  </>
                )}
              </div>
              <div className="setgrid">
                <TextField label="Rename to (optional)" value={pd.rename} disabled={pBusy} placeholder={name}
                  onChange={(v) => setP('rename', v)} />
                <TextField label="Kind" value={pd.kind} disabled={pBusy}
                  onChange={(v) => setP('kind', v)} />
                <TextField label="Endpoint" value={pd.endpoint} disabled={pBusy}
                  onChange={(v) => setP('endpoint', v)} />
                <TextField label="Model" value={pd.model} disabled={pBusy}
                  onChange={(v) => setP('model', v)} />
                <TextField label="API key env var (optional)" value={pd.api_key_env} disabled={pBusy} placeholder="e.g. BASALT_API_KEY"
                  onChange={(v) => setP('api_key_env', v)} />
                <TextField label="Credential name (optional)" value={pd.credential_name} disabled={pBusy}
                  onChange={(v) => setP('credential_name', v)} />
              </div>
            </div>
          );
        })}

        <div className="provblock">
          <h3 style={{ margin: '4px 0 10px', fontSize: 14 }}>Add provider</h3>
          <div className="setgrid">
            <TextField label="Name" value={newProv.name} disabled={busy === 'prov:new'}
              onChange={(v) => setNewProv({ ...newProv, name: v })} />
            <TextField label="Kind" value={newProv.kind} disabled={busy === 'prov:new'} placeholder="openai-compat"
              onChange={(v) => setNewProv({ ...newProv, kind: v })} />
            <TextField label="Endpoint" value={newProv.endpoint} disabled={busy === 'prov:new'} placeholder="https://…/v1"
              onChange={(v) => setNewProv({ ...newProv, endpoint: v })} />
            <TextField label="Model" value={newProv.model} disabled={busy === 'prov:new'}
              onChange={(v) => setNewProv({ ...newProv, model: v })} />
            <TextField label="API key env var (optional)" value={newProv.api_key_env} disabled={busy === 'prov:new'}
              onChange={(v) => setNewProv({ ...newProv, api_key_env: v })} />
            <TextField label="Credential name (optional)" value={newProv.credential_name} disabled={busy === 'prov:new'}
              onChange={(v) => setNewProv({ ...newProv, credential_name: v })} />
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="primary" disabled={busy === 'prov:new' || !newProv.name || !newProv.kind || !newProv.endpoint || !newProv.model}
              onClick={addProvider}>
              {busy === 'prov:new' ? 'Adding…' : 'Add provider'}
            </button>
          </div>
        </div>
      </section>

      <section className="card" aria-label="Routing settings">
        <h2>Routing</h2>
        <table className="kv" style={{ marginBottom: 14 }}>
          <tbody>
            {Object.entries(routing).map(([role, prov]) => (
              <tr key={role}><td className="k">{role}</td><td className="mono">{String(prov)}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="setgrid">
          <SelectField label="Role" value={routeDraft.role} options={['brain', 'speech', 'decide', 'motor', 'verify']}
            onChange={(v) => setRouteDraft({ ...routeDraft, role: v })} />
          <SelectField label="Provider" value={routeDraft.provider || ''}
            options={['', ...Object.keys(providers)]} onChange={(v) => setRouteDraft({ ...routeDraft, provider: v })} />
          <TextField label="Model override (optional)" value={routeDraft.model}
            onChange={(v) => setRouteDraft({ ...routeDraft, model: v })} />
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="primary" disabled={busy === 'route' || !routeDraft.provider} onClick={saveRoute}>
            {busy === 'route' ? 'Saving…' : 'Apply route'}
          </button>
          <span className="hint">Applies to new sessions.</span>
        </div>
      </section>
    </>
  );
}

export default function App() {
  const [tab, setTab] = useState('Chat');
  const [health, setHealth] = useState(null);
  const [healthErr, setHealthErr] = useState('');
  const [voice, setVoice] = useState(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceErr, setVoiceErr] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [log, setLog] = useState(() => {
    try { return JSON.parse(localStorage.getItem('dd-chat-log') || '[]'); } catch { return []; }
  });
  const [session, setSession] = useState(null);
  const [config, setConfig] = useState(null);
  const [doctor, setDoctor] = useState(null);
  const [loading, setLoading] = useState('');
  const [testResults, setTestResults] = useState({});
  const logEndRef = useRef(null);
  const promptRef = useRef(null);

  useEffect(() => {
    try { localStorage.setItem('dd-chat-log', JSON.stringify(log.slice(-30))); } catch { /* private mode */ }
    logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [log]);

  const refreshHealth = useCallback(async () => {
    try { setHealth(await api('/api/health')); setHealthErr(''); }
    catch (e) { setHealth(null); setHealthErr(e.message); }
  }, []);
  const refreshVoice = useCallback(async () => {
    try { setVoice(await api('/api/voice/status')); } catch { /* optional */ }
  }, []);

  useEffect(() => { refreshHealth(); refreshVoice(); }, [refreshHealth, refreshVoice]);

  // Elapsed timer + progress cursor while a prompt runs (30s waits must read as progress).
  useEffect(() => {
    document.body.classList.toggle('sending', sending);
    if (!sending) { setElapsed(0); return undefined; }
    const t0 = Date.now();
    const id = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 500);
    return () => { clearInterval(id); document.body.classList.remove('sending'); };
  }, [sending]);

  // Ctrl+K focuses the prompt box from anywhere (power-user accelerator).
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setTab('Chat');
        requestAnimationFrame(() => promptRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loadSession = useCallback(async () => {
    setLoading('session');
    try { setSession(await api('/api/status')); } catch (e) { setSession({ error: e.message }); }
    setLoading('');
  }, []);
  const loadConfig = useCallback(async () => {
    setLoading('config');
    try { setConfig(await api('/api/config')); } catch (e) { setConfig({ error: e.message }); }
    setLoading('');
  }, []);
  const loadDoctor = useCallback(async () => {
    setLoading('doctor');
    try { setDoctor(await api('/api/doctor')); } catch (e) { setDoctor({ error: e.message }); }
    setLoading('');
  }, []);

  useEffect(() => {
    if (tab === 'Session') { loadSession(); loadConfig(); }
    if (tab === 'Providers') loadConfig();
    if (tab === 'Doctor') loadDoctor();
    if (tab === 'Voice') refreshVoice();
    if (tab === 'Settings') loadConfig();
  }, [tab, loadSession, loadConfig, loadDoctor, refreshVoice]);

  const sendPrompt = async () => {
    const p = prompt.trim();
    if (!p || sending) return;
    setLog((l) => [...l, { role: 'user', text: p, at: new Date().toISOString() }]);
    setPrompt('');
    setSending(true);
    try {
      const r = await api('/api/prompt', { method: 'POST', body: JSON.stringify({ prompt: p }) });
      setLog((l) => [...l, {
        role: 'bot', text: cleanAnswer(r.stdout), at: new Date().toISOString(),
        ms: r.ms, exitCode: r.exitCode, timedOut: r.timedOut, rawStdout: r.stdout, stderr: r.stderr,
      }]);
    } catch (e) {
      setLog((l) => [...l, { role: 'bot', text: `Error: ${e.message}`, at: new Date().toISOString(), error: true }]);
    } finally {
      setSending(false);
      refreshVoice();
      promptRef.current?.focus();
    }
  };

  const cancelPrompt = async () => {
    try { await api('/api/prompt/cancel', { method: 'POST', body: '{}' }); } catch { /* best effort */ }
  };

  const toggleVoice = async (start) => {
    setVoiceBusy(true);
    setVoiceErr('');
    try { await api(start ? '/api/voice/start' : '/api/voice/stop', { method: 'POST', body: '{}' }); }
    catch (e) { setVoiceErr(e.message); }
    finally { setVoiceBusy(false); refreshVoice(); }
  };

  const testProvider = async (name, role) => {
    setTestResults((t) => ({ ...t, [name]: { busy: true } }));
    try {
      const r = await api('/api/provider-test', { method: 'POST', body: JSON.stringify({ name, role }) });
      setTestResults((t) => ({ ...t, [name]: r }));
    } catch (e) {
      setTestResults((t) => ({ ...t, [name]: { error: e.message } }));
    }
  };

  const providers = config?.data?.providers || {};
  const routing = config?.data?.routing || {};
  const sess = session?.data?.status || session?.data || null;
  const checks = doctor?.data?.checks || [];
  const voiceRunning = !!voice?.running;
  const version = health?.deskdive ? String(health.deskdive).replace(/^deskdive\s*/i, '') : '';

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to main content</a>

      <aside className="sidebar">
        <div className="brand">
          <span className="mark" aria-hidden="true">D</span>
          <h1>DeskDive</h1>
          <div className="sub">Local console · Basalt brain · Whisper voice</div>
        </div>
        <nav aria-label="Primary">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`navbtn${tab === t.id ? ' active' : ''}`}
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => setTab(t.id)}
            >
              {t.icon}<span>{t.label}</span>
            </button>
          ))}
        </nav>
        <div className="foot">
          <span className="faint" style={{ fontSize: 12.5 }}>Local only · 127.0.0.1:8787</span>
        </div>
      </aside>

      <main className="main" id="main" tabIndex={-1}>
        <div className="statusstrip" role="status" aria-atomic="true">
          <Stat cls={health ? 'ok' : 'bad'}>
            {health ? <>Engine <b>connected</b>{version ? <> · deskdive <b>{version}</b></> : null}</> : <>Engine <b>unavailable</b>{healthErr ? <> ({healthErr})</> : '…'}</>}
          </Stat>
          <Stat cls={voiceRunning ? 'live' : 'none'}>{voiceRunning ? <>Microphone <b>listening</b>{voice.pid ? <> · PID <b>{voice.pid}</b></> : null}</> : <>Microphone <b>idle</b></>}</Stat>
          <Stat cls="none">Typed prompts route to <b>Basalt</b> · voice to <b>Whisper</b></Stat>
        </div>

        <div className="pagehead">
          <h1>{tab}</h1>
          <div className="lede">{LEDE[tab]}</div>
        </div>

        {tab === 'Chat' && (
          <section className="card" aria-label="Prompt chat">
            <div className="chatlog" aria-busy={sending}>
              {log.length === 0 && (
                <div className="muted">No prompts yet. Typed prompts run a fresh one-shot DeskDive session (about 5–30s while the model works).</div>
              )}
              {log.map((m, i) => (
                <div key={i} className={`bubble ${m.role === 'user' ? 'user' : 'bot'}`}>
                  <div>{m.text}</div>
                  <div className="meta">
                    {new Date(m.at).toLocaleTimeString()}
                    {m.ms != null ? ` · ${(m.ms / 1000).toFixed(1)}s` : ''}
                    {m.exitCode != null ? ` · exit ${m.exitCode}` : ''}
                    {m.timedOut ? ' · timed out' : ''}
                  </div>
                  {(m.rawStdout || m.stderr) && (
                    <details>
                      <summary className="muted">details</summary>
                      <pre className="out" style={{ marginTop: 8 }}>{m.rawStdout || ''}{m.stderr ? `\n--- stderr ---\n${m.stderr}` : ''}</pre>
                    </details>
                  )}
                </div>
              ))}
              {sending && (
                <div className="bubble bot thinking" role="status">
                  <span className="spin" aria-hidden="true" />
                  <span>Thinking… session running</span>
                  <span className="elapsed" aria-label={`${elapsed} seconds elapsed`}>{elapsed}s</span>
                </div>
              )}
              <div ref={logEndRef} />
            </div>

            <label className="fieldlabel" htmlFor="prompt-input">Command for DeskDive</label>
            <textarea
              id="prompt-input"
              ref={promptRef}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendPrompt(); } }}
              placeholder="e.g. describe what is on this screen"
              aria-describedby="prompt-help"
              disabled={sending || voiceRunning}
            />
            <div className="hint" id="prompt-help">Ctrl+Enter sends · Ctrl+K jumps here. Steps that click or type still need your Confirm on the desktop.</div>

            <div className="row" style={{ marginTop: 12 }}>
              {sending ? (
                <button className="danger" onClick={cancelPrompt}>Cancel</button>
              ) : (
                <button className="primary" onClick={sendPrompt} disabled={voiceRunning || !prompt.trim()}>
                  Send prompt
                </button>
              )}
              <button onClick={() => setLog([])} disabled={log.length === 0 || sending}>Clear log</button>
              {voiceRunning && <span className="muted">Voice session running — stop it on the Voice page to type here.</span>}
            </div>
            <div className="row tight" style={{ marginTop: 10 }}>
              <span className="muted">Try:</span>
              {EXAMPLES.map((ex) => (
                <button key={ex} className="small" onClick={() => setPrompt(ex)} disabled={sending}>{ex}</button>
              ))}
            </div>
          </section>
        )}

        {tab === 'Session' && (
          <>
            <section className="card" aria-label="Session status">
              <div className="row">
                <h2 style={{ margin: 0 }}>Session status</h2>
                <div className="spacer" />
                <button onClick={loadSession} disabled={loading === 'session'} aria-busy={loading === 'session'}>
                  {loading === 'session' ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>
              {session?.error && <div className="err" role="alert" style={{ marginTop: 10 }}>{session.error}</div>}
              {sess ? (
                <table className="kv" style={{ marginTop: 10 }}>
                  <tbody>
                    <tr><td className="k">State</td><td>{sess.session?.state || sess.state || '—'}</td></tr>
                    <tr><td className="k">Route</td><td className="mono">{sess.active_route || '—'}</td></tr>
                    <tr><td className="k">Session</td><td className="mono">{sess.session?.session_id || '—'}</td></tr>
                    <tr><td className="k">Daemon PID</td><td>{sess.instance?.pid || '—'}</td></tr>
                    <tr><td className="k">Voice device</td><td>{sess.voice_device || '—'}</td></tr>
                  </tbody>
                </table>
              ) : (
                <div className="muted" style={{ marginTop: 10 }}>
                  No session data. DeskDive may not be running — start it from the Voice page or a terminal with <span className="mono">deskdive run</span>.
                </div>
              )}
              {session?.raw && !sess && <pre className="out" style={{ marginTop: 12 }}>{session.raw}</pre>}
            </section>

            <section className="card" aria-label="Effective configuration">
              <div className="row">
                <h2 style={{ margin: 0 }}>Effective config</h2>
                <div className="spacer" />
                <button onClick={loadConfig} disabled={loading === 'config'} aria-busy={loading === 'config'}>
                  {loading === 'config' ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>
              {config?.error && <div className="err" role="alert" style={{ marginTop: 10 }}>{config.error}</div>}
              {config?.data ? (
                <table className="kv" style={{ marginTop: 10 }}>
                  <tbody>
                    <tr><td className="k">Routing</td><td className="mono">{JSON.stringify(routing)}</td></tr>
                    {Object.entries(providers).map(([name, p]) => (
                      <tr key={name}><td className="k">provider: {name}</td><td className="mono">{p.kind} · {p.endpoint} · {p.model}</td></tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="muted" style={{ marginTop: 10 }}>No config loaded yet.</div>
              )}
            </section>
          </>
        )}

        {tab === 'Voice' && (
          <section className="card" aria-label="Microphone session">
            <h2>Microphone session</h2>
            <div className="row">
              <Stat cls={voiceRunning ? 'live' : 'none'}>{voiceRunning ? <><b>Listening</b></> : 'Off'}</Stat>
              {voice?.startedAt && <span className="muted">started {new Date(voice.startedAt).toLocaleString()}</span>}
              <div className="spacer" />
              {!voiceRunning ? (
                <button className="primary" onClick={() => toggleVoice(true)} disabled={voiceBusy}>Start voice</button>
              ) : (
                <button className="danger" onClick={() => toggleVoice(false)} disabled={voiceBusy}>Stop voice</button>
              )}
              <button onClick={refreshVoice} disabled={voiceBusy}>Refresh</button>
            </div>
            <div className="hint">
              Starts a listening session with your microphone. Speak a command — what you say and the answers appear in the log below. Stop ends the session.
            </div>
            {voiceErr && <div className="err" role="alert" style={{ marginTop: 8 }}>{voiceErr}</div>}
            <pre className="out tall" style={{ marginTop: 12 }} aria-label="Voice session log" aria-live="off">{voice?.tail || '(no voice output yet)'}</pre>
          </section>
        )}

        {tab === 'Providers' && (
          <section className="card" aria-label="Providers">
            <div className="row">
              <h2 style={{ margin: 0 }}>Providers</h2>
              <div className="spacer" />
              <button onClick={loadConfig} disabled={loading === 'config'} aria-busy={loading === 'config'}>
                {loading === 'config' ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
            {Object.keys(providers).length === 0 && <div className="muted" style={{ marginTop: 10 }}>No providers loaded.</div>}
            {Object.entries(providers).map(([name, p]) => {
              const role = name === 'whisper' ? 'speech' : 'brain';
              const r = testResults[name];
              return (
                <div key={name} style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                  <div className="row">
                    <strong>{name}</strong>
                    <span className="mono muted">{p.kind} · {p.endpoint} · {p.model}</span>
                    <div className="spacer" />
                    <button className="small" onClick={() => testProvider(name, role)} disabled={r?.busy} aria-busy={!!r?.busy}>
                      {r?.busy ? 'Testing…' : 'Test'}
                    </button>
                  </div>
                  {r && !r.busy && (
                    <pre className="out" style={{ marginTop: 8 }}>{r.error ? `Error: ${r.error}` : JSON.stringify(r.data ?? r.raw ?? r, null, 2)}</pre>
                  )}
                  {name === 'openai-compat' && (
                    <div className="hint">Note: DeskDive&apos;s test probes the bare endpoint without your key, so Basalt shows 404 here. The real prompt path (POST + key) returns 200 — trust the Chat page.</div>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {tab === 'Doctor' && (
          <section className="card" aria-label="Doctor checks">
            <div className="row">
              <h2 style={{ margin: 0 }}>Doctor</h2>
              {doctor?.cached && <Stat cls="none">cached</Stat>}
              <div className="spacer" />
              <button onClick={loadDoctor} disabled={loading === 'doctor'} aria-busy={loading === 'doctor'}>
                {loading === 'doctor' ? 'Running…' : 'Run doctor'}
              </button>
            </div>
            {doctor?.error && <div className="err" role="alert" style={{ marginTop: 10 }}>{doctor.error}</div>}
            {doctor?.data ? (
              <>
                <div className="row" style={{ marginTop: 10 }}>
                  <span>Status: <strong>{doctor.data.status}</strong></span>
                  {(doctor.data.next_steps || []).map((s) => <Stat key={s} cls="bad">{s}</Stat>)}
                </div>
                <table className="kv" style={{ marginTop: 12 }}>
                  <tbody>
                    {checks.map((c, i) => (
                      <tr key={i}>
                        <td className="k">{c.name}</td>
                        <td className={c.ok ? 'check-ok' : 'check-bad'}>{c.ok ? 'ok' : 'check'}</td>
                        <td>{c.detail}{c.fix ? <div className="muted">Fix: {c.fix}</div> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="hint">The Basalt <span className="mono">404</span> and mic lines during <span className="mono">speech=disabled</span> sessions are known probe artifacts — see Providers note.</div>
              </>
            ) : (
              <div className="muted" style={{ marginTop: 10 }}>Doctor not run yet.</div>
            )}
          </section>
        )}

        {tab === 'Settings' && (
          <SettingsPage config={config} loadConfig={loadConfig} voiceRunning={voiceRunning} />
        )}
      </main>
    </div>
  );
}
