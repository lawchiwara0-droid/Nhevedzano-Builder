import { useEffect, useState } from 'react';
import { auth } from '../firebase';
import { ProgrammeEvent, UserRole } from '../types/programme';

interface Meeting { name: string; on: boolean; day: number; when: number }
interface Special { name: string; date: string }
interface Draft { meetings: Meeting[]; specials: Special[] }

interface Props {
  role: UserRole;
  year: number;
  events: ProgrammeEvent[];
  onOpen: (section: 'import' | 'admin' | 'dashboard') => void;
  onApprove: () => Promise<void>;
  onSignOut: () => void;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const big = 'w-full rounded-xl px-4 py-4 text-lg font-semibold text-white bg-navy disabled:opacity-40';
const plain = 'w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-base';
const show = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function SimpleHome(props: Props) {
  return (
    <main className="mx-auto max-w-md space-y-3 p-3">
      {props.role === 'national_admin' ? <Admin {...props} /> : <Pastor {...props} />}
      <div className="flex justify-between py-2 text-base underline">
        <button type="button" onClick={() => props.onOpen('dashboard')}>Zvimwe / More</button>
        <button type="button" onClick={props.onSignOut}>Buda / Sign out</button>
      </div>
    </main>
  );
}

function Admin({ year, events, onOpen, onApprove }: Props) {
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const drafts = events
    .filter((e) => e.level === 'national' && ['Proposed', 'Pending approval', 'Approved'].includes(e.status))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  if (checking) {
    return (
      <>
        <h1 className="font-serif text-2xl text-navy">Check, then approve</h1>
        <ul className="max-h-[55vh] overflow-y-auto">
          {drafts.map((e) => (
            <li key={e.id} className="border-b border-line py-2"><b>{show(e.startDate)}</b> {e.title}</li>
          ))}
        </ul>
        <button
          type="button"
          className={big}
          disabled={busy || !drafts.length}
          onClick={async () => {
            setBusy(true);
            try { await onApprove(); } finally { setBusy(false); }
          }}
        >
          {busy ? 'Approving…' : drafts.length ? `Approve all ${drafts.length}` : 'Nothing left to approve'}
        </button>
        <button type="button" className={plain} onClick={() => setChecking(false)}>Back</button>
      </>
    );
  }

  return (
    <>
      <h1 className="font-serif text-2xl text-navy">National admin {year}</h1>
      <button type="button" className={big} onClick={() => onOpen('import')}>1. Upload national calendar</button>
      <button type="button" className={big} onClick={() => setChecking(true)}>2. Approve drafts ({drafts.length})</button>
      <button type="button" className={big} onClick={() => onOpen('admin')}>3. Add pastors</button>
    </>
  );
}

function Pastor({ year, events }: Props) {
  const key = `nhevedzano-draft-${year}`;
  const [step, setStep] = useState(1);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) return JSON.parse(saved);
    } catch { /* start fresh */ }
    return { meetings: [], specials: [] };
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(draft)); } catch { /* not saved */ }
  }, [key, draft]);

  const create = async () => {
    setBusy(true);
    setNote('');
    try {
      const token = await auth?.currentUser?.getIdToken();
      const res = await fetch('/api/assistant/nhevedzano', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text, year }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (!data.meetings.length && !data.specials.length) throw new Error('Nyora mazuva / Please include the days or dates.');
      setDraft((d) => ({
        meetings: [...d.meetings.filter((m) => m.on && !data.meetings.some((a: Meeting) => a.name === m.name)), ...data.meetings],
        specials: [...d.specials.filter((s) => !data.specials.some((a: Special) => a.name === s.name && a.date === s.date)), ...data.specials],
      }));
      setText('');
      setStep(2);
    } catch (err) {
      setNote(err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const official = events.filter(
    (e) => (e.level === 'national' || e.level === 'rh') && e.status !== 'Cancelled' && e.startDate.startsWith(`${year}-`),
  );
  const local: Array<{ date: string; text: string; remove?: () => void }> = [];
  draft.specials.forEach((s, i) => local.push({
    date: s.date,
    text: s.name,
    remove: () => setDraft((d) => ({ ...d, specials: d.specials.filter((_, j) => j !== i) })),
  }));
  draft.meetings.filter((m) => m.on && m.when > 0).forEach((m) => {
    for (let month = 0; month < 12; month++) {
      const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
      const day = 1 + ((m.day - first + 7) % 7) + (m.when - 1) * 7;
      local.push({ date: new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10), text: m.name });
    }
  });
  const rows = [...official.map((e) => ({ date: e.startDate, text: `${e.title} ★`, remove: undefined })), ...local]
    .sort((a, b) => a.date.localeCompare(b.date));
  const clash = (d: string) => official.find((e) => d >= e.startDate && d <= (e.endDate || e.startDate));
  const weekly = draft.meetings.filter((m) => m.on && m.when === 0);
  const monthly = draft.meetings.filter((m) => m.on && m.when > 0);
  const message = [
    `NHEVEDZANO ${year}`,
    ...weekly.map((m) => `Every ${DAYS[m.day]}: ${m.name}`),
    '',
    ...rows.map((r) => `${show(r.date)} - ${r.text}`),
  ].join('\n');

  const drop = (name: string) => setDraft((d) => ({ ...d, meetings: d.meetings.filter((m) => m.name !== name) }));

  return (
    <>
      <p className="text-base text-ink-muted">Danho {step} / Step {step} of 3</p>
      {step === 1 && (
        <>
          <h1 className="font-serif text-2xl text-navy">Munoitei? / What does your church do?</h1>
          <textarea
            className={plain}
            rows={6}
            placeholder="Sunday service every week. Women meet first Saturday. Revival 14 to 16 August."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="button" className={big} disabled={busy || !text.trim()} onClick={() => void create()}>
            {busy ? 'Mirai… / Please wait…' : 'Gadzira / Create'}
          </button>
          {note && <p role="alert" className="text-crimson">{note}</p>}
          <button type="button" className={plain} onClick={() => setStep(2)}>See my calendar</button>
        </>
      )}
      {step === 2 && (
        <>
          <h1 className="font-serif text-2xl text-navy">Tarisai / Check</h1>
          {[...weekly, ...monthly].map((m) => (
            <button type="button" key={m.name} className={plain} onClick={() => drop(m.name)}>
              {m.name}: {DAYS[m.day]}, {m.when ? `week ${m.when} monthly` : 'every week'} ✕
            </button>
          ))}
          <ul className="max-h-[45vh] overflow-y-auto">
            {rows.map((r, i) => (
              <li key={i} className="flex justify-between gap-2 border-b border-line py-2">
                <span>
                  <b>{show(r.date)}</b> {r.text}
                  {!r.text.endsWith('★') && clash(r.date) && <span className="block text-crimson">Same day as {clash(r.date)!.title}</span>}
                </span>
                {r.remove && <button type="button" className="px-3 text-lg" aria-label={`Remove ${r.text}`} onClick={r.remove}>✕</button>}
              </li>
            ))}
          </ul>
          <button type="button" className={big} onClick={() => setStep(3)}>Mberi / Next</button>
          <button type="button" className={plain} onClick={() => setStep(1)}>Wedzera / Add more</button>
        </>
      )}
      {step === 3 && (
        <>
          <h1 className="font-serif text-2xl text-navy">Tumirai / Share</h1>
          <button
            type="button"
            className={big}
            onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank')}
          >
            Send on WhatsApp
          </button>
          <button type="button" className={plain} onClick={() => setStep(2)}>Back</button>
        </>
      )}
    </>
  );
}
