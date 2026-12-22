import { useEffect, useState } from 'react';
import { auth } from '../firebase';
import { ProgrammeEvent } from '../types/programme';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WHEN = ['Every week', '1st of the month', '2nd of the month', '3rd of the month', '4th of the month'];

interface Meeting { name: string; on: boolean; day: number; when: number }
interface Special { name: string; date: string }

const START: Meeting[] = [
  'Sunday service', 'Prayer meeting', 'Bible study', 'Women’s meeting', 'Men’s meeting', 'Youth meeting',
].map((name, i) => ({ name, on: false, day: i === 0 ? 0 : i, when: 0 }));

const show = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function monthlyDates(year: number, day: number, nth: number) {
  return Array.from({ length: 12 }, (_, m) => {
    const first = new Date(Date.UTC(year, m, 1)).getUTCDay();
    const date = 1 + ((day - first + 7) % 7) + (nth - 1) * 7;
    return new Date(Date.UTC(year, m, date)).toISOString().slice(0, 10);
  });
}

export function PastorQuickBuilder({ year, events }: { year: number; events: ProgrammeEvent[] }) {
  const key = `nhevedzano-draft-${year}`;
  const [draft, setDraft] = useState<{ meetings: Meeting[]; specials: Special[] }>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) return JSON.parse(saved);
    } catch { /* start fresh */ }
    return { meetings: START, specials: [] };
  });
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [request, setRequest] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const create = async () => {
    setBusy(true);
    setNote('');
    try {
      const token = await auth?.currentUser?.getIdToken();
      if (!token) throw new Error('Please sign in first.');
      const res = await fetch('/api/assistant/nhevedzano', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text: request, year }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create the calendar.');
      const added: Meeting[] = data.meetings;
      const extra: Special[] = data.specials;
      setDraft((d) => ({
        meetings: [...d.meetings.filter((m) => !added.some((a) => a.name.toLowerCase() === m.name.toLowerCase())), ...added],
        specials: [...d.specials.filter((s) => !extra.some((e) => e.name === s.name && e.date === s.date)), ...extra],
      }));
      setNote(added.length + extra.length ? 'Added. Please check everything below.' : 'Nothing was added. Include the days or dates.');
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not create the calendar.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(draft)); } catch { /* not saved */ }
  }, [key, draft]);

  // Official dates are copied straight from the master calendar, never rewritten.
  const official = events.filter(
    (e) => (e.level === 'national' || e.level === 'rh') && e.status !== 'Cancelled' && e.startDate.startsWith(`${year}-`),
  );
  const clash = (d: string) => official.find((e) => d >= e.startDate && d <= (e.endDate || e.startDate))?.title;

  const local = [
    ...draft.meetings.filter((m) => m.on && m.when > 0).flatMap((m) =>
      monthlyDates(year, m.day, m.when).map((d) => ({ date: d, name: m.name }))),
    ...draft.specials,
  ];
  const rows = [
    ...official.map((e) => ({ date: e.startDate, text: `${e.title} (${e.level === 'national' ? 'National' : 'Rangano Huru'})`, warn: '' })),
    ...local.map((l) => ({ date: l.date, text: l.name, warn: clash(l.date) || '' })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const weekly = draft.meetings.filter((m) => m.on && m.when === 0);

  const message = [
    `NHEVEDZANO ${year}`,
    ...(weekly.length ? ['', 'Every week:', ...weekly.map((m) => `• ${DAYS[m.day]}: ${m.name}`)] : []),
    '',
    ...rows.map((r) => `${show(r.date)} - ${r.text}`),
  ].join('\n');

  const update = (i: number, change: Partial<Meeting>) =>
    setDraft((d) => ({ ...d, meetings: d.meetings.map((m, j) => (j === i ? { ...m, ...change } : m)) }));

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ text: message });
      else {
        await navigator.clipboard.writeText(message);
        window.alert('Calendar copied. Paste it into WhatsApp.');
      }
    } catch { /* sharing cancelled */ }
  };

  const box = 'rounded-lg border border-line bg-surface px-3 py-3 text-base';

  return (
    <section className="screen-only mb-6 rounded-xl border border-gold-border bg-surface p-4 space-y-4">
      <h2 className="font-serif text-xl text-navy">Gadzira Nhevedzano / Make your calendar</h2>
      <p className="text-sm text-ink-muted">
        1. {official.length ? `Mazuva ekereke ${official.length} atovemo. / ${official.length} church dates are already in.` : 'National dates are not in yet. Ask your church admin.'}
      </p>

      <div className="space-y-2">
        <p className="text-lg font-semibold">2. Nyora zvamunoita / Say what you do</p>
        <textarea
          className={`${box} w-full`}
          rows={4}
          placeholder="Sunday service every week. Women meet on the first Saturday. Revival 14 to 16 August."
          value={request}
          onChange={(e) => setRequest(e.target.value)}
        />
        <button
          type="button"
          className="w-full rounded-lg bg-navy px-4 py-3 font-semibold text-white disabled:opacity-40"
          disabled={busy || !request.trim()}
          onClick={() => void create()}
        >
          {busy ? 'Creating…' : 'Gadzira / Create'}
        </button>
        {note && <p className="text-sm" role="status">{note}</p>}
      </div>

      <details>
        <summary className="cursor-pointer py-2 text-base underline">Sarudza nemaoko / Choose by hand</summary>
      <div className="space-y-2">
        {draft.meetings.map((m, i) => (
          <div key={m.name} className="flex flex-wrap items-center gap-2">
            <label className="flex min-w-40 items-center gap-2 text-sm">
              <input type="checkbox" checked={m.on} onChange={(e) => update(i, { on: e.target.checked })} />
              {m.name}
            </label>
            {m.on && (
              <>
                <select className={box} value={m.day} onChange={(e) => update(i, { day: Number(e.target.value) })}>
                  {DAYS.map((d, n) => <option key={d} value={n}>{d}</option>)}
                </select>
                <select className={box} value={m.when} onChange={(e) => update(i, { when: Number(e.target.value) })}>
                  {WHEN.map((w, n) => <option key={w} value={n}>{w}</option>)}
                </select>
              </>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <p className="text-lg font-semibold">Chimwe chiitiko / Special event</p>
        <div className="flex flex-wrap gap-2">
          <input className={box} placeholder="e.g. Revival" value={name} onChange={(e) => setName(e.target.value)} />
          <input className={box} type="date" min={`${year}-01-01`} max={`${year}-12-31`} value={date} onChange={(e) => setDate(e.target.value)} />
          <button
            type="button"
            className="rounded-lg bg-navy px-4 py-2 text-sm text-white disabled:opacity-40"
            disabled={!name.trim() || !date.startsWith(`${year}-`)}
            onClick={() => {
              setDraft((d) => ({ ...d, specials: [...d.specials, { name: name.trim(), date }] }));
              setName('');
              setDate('');
            }}
          >
            Add
          </button>
        </div>
        {draft.specials.map((s, i) => (
          <button
            type="button"
            key={`${s.date}-${i}`}
            className={`${box} mr-2`}
            onClick={() => setDraft((d) => ({ ...d, specials: d.specials.filter((_, j) => j !== i) }))}
          >
            {show(s.date)} {s.name} ✕
          </button>
        ))}
      </div>

      </details>

      <div className="space-y-2">
        <p className="text-lg font-semibold">3. Tarisai motumira / Check and share</p>
        <ul className="max-h-80 overflow-y-auto text-sm">
          {rows.map((r, i) => (
            <li key={i} className="border-b border-line py-1">
              <b>{show(r.date)}</b> {r.text}
              {r.warn && <span className="block text-crimson">Same day as: {r.warn}</span>}
            </li>
          ))}
        </ul>
        <button type="button" className="w-full rounded-lg bg-cong px-4 py-3 font-semibold text-white" onClick={() => void share()}>
          Tumirai / Share
        </button>
      </div>
    </section>
  );
}
