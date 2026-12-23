import { useEffect, useState } from 'react';
import { auth } from '../firebase';
import { ProgrammeEvent, UserRole } from '../types/programme';

interface Row { date: string; end: string; title: string; venue: string }

interface Props {
  role: UserRole;
  year: number;
  events: ProgrammeEvent[];
  onOpen: (section: 'import' | 'admin' | 'dashboard') => void;
  onApprove: () => Promise<void>;
  onSignOut: () => void;
}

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

function Admin(props: Props) {
  const { year, events, onOpen, onApprove } = props;
  const [asPastor, setAsPastor] = useState(false);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const drafts = events
    .filter((e) => e.level === 'national' && ['Proposed', 'Pending approval', 'Approved'].includes(e.status))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  if (asPastor) {
    return (
      <>
        <button type="button" className={plain} onClick={() => setAsPastor(false)}>Back to admin</button>
        <Pastor {...props} />
      </>
    );
  }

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
      <button type="button" className={big} onClick={() => setAsPastor(true)}>4. Make a congregation nhevedzano</button>
    </>
  );
}

const DAY = 86400000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const COMMON = ['Dare', 'Finance meeting', 'Katikasi', 'Big Sunday', 'Pfigamwedzi', 'Sungano yemadzimai', 'Sungano yevarume', 'Sungano yevakomana', 'Sungano yevasikana', 'Chirairo'];
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

// Moves last year's date to the matching day in the new year.
function move(date: string, title: string, from: number, to: number) {
  const [, m, d] = date.split('-').map(Number);
  const old = Date.UTC(from, m - 1, d);
  if (/kuberekwa|christmas|gore idzva|zuva ?guru|kuvamb|new year/i.test(title)) return Date.UTC(to, m - 1, d);
  if (/easter|kutambura|kukwira|pente[ck]o/i.test(title)) return easter(to) + (old - easter(from));
  const weekday = new Date(old).getUTCDay();
  const first = 1 + ((weekday - new Date(Date.UTC(to, m - 1, 1)).getUTCDay() + 7) % 7);
  const days = new Date(Date.UTC(to, m, 0)).getUTCDate();
  const isLast = d + 7 > new Date(Date.UTC(from, m, 0)).getUTCDate();
  let day = first + (Math.ceil(d / 7) - 1) * 7;
  if (isLast || day > days) day = first + Math.floor((days - first) / 7) * 7;
  return Date.UTC(to, m - 1, day);
}

const clean = (t: string) => t.toLowerCase().replace(/[^a-z]/g, '');
const escape = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const range = (r: Row) =>
  r.end && r.end !== r.date ? `${r.date.slice(8)} - ${r.end.slice(8)}` : r.date.slice(8);

function Pastor({ year, events }: Props) {
  const key = `nhevedzano-v2-${year}`;
  const [data, setData] = useState<{ church: string; theme: string; contacts: string; rows: Row[] }>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) return JSON.parse(saved);
    } catch { /* start fresh */ }
    return { church: '', theme: '', contacts: '', rows: [] };
  });
  const [from, setFrom] = useState(year - 1);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(data)); } catch { /* not saved */ }
  }, [key, data]);

  const official = events.filter(
    (e) => (e.level === 'national' || e.level === 'rh') && e.status !== 'Cancelled' && e.startDate.startsWith(`${year}-`),
  );

  const generate = async () => {
    setBusy(true);
    setNote('');
    try {
      let local = data.rows;
      if (file) {
        const form = new FormData();
        form.append('files', file);
        form.append('programmeYear', String(from));
        const token = await auth?.currentUser?.getIdToken();
        const res = await fetch('/api/import/extract', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
        const out = await res.json();
        const item = out.results?.[0];
        if (!item?.ok) throw new Error(item?.error || out.error || 'Could not read that file.');
        local = (item.events as Array<{ title: string; startDate: string; endDate?: string; venue?: string; isPublicHoliday?: boolean; isSchoolTerm?: boolean }>)
          .filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.startDate) && !e.isPublicHoliday && !e.isSchoolTerm)
          // Sunday services are not listed. National items come from the master calendar.
          .filter((e) => !/sunday service|morning service/i.test(e.title))
          .filter((e) => !official.length || !/national|r\/h|rangano huru|synod|synodhi|board of g|mthc|rcu/i.test(e.title))
          .filter((e) => !official.some((o) => clean(o.title) === clean(e.title)))
          .map((e) => {
            const start = move(e.startDate, e.title, from, year);
            const length = e.endDate ? Math.max(0, Date.parse(e.endDate) - Date.parse(e.startDate)) : 0;
            return { date: iso(start), end: iso(start + Math.min(length, 100 * DAY)), title: e.title, venue: e.venue || '' };
          });
      }
      setData((d) => ({ ...d, rows: local }));
      setFile(null);
      setNote(`Done: ${local.length} church and ${official.length} national dates. Check them below.`);
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const edit = (i: number, change: Partial<Row>) =>
    setData((d) => ({ ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, ...change } : r)) }));
  const add = (title: string) =>
    setData((d) => ({ ...d, rows: [{ date: `${year}-01-01`, end: '', title, venue: '' }, ...d.rows] }));
  const clash = (r: Row) =>
    official.find((o) => r.date <= (o.endDate || o.startDate) && (r.end || r.date) >= o.startDate)?.title;

  const all: Row[] = [
    ...official.map((e) => ({ date: e.startDate, end: e.endDate, title: e.title, venue: e.venue || '' })),
    ...data.rows,
  ].sort((a, b) => a.date.localeCompare(b.date));

  const download = () => {
    const body = MONTHS.map((name, m) => {
      const list = all.filter((r) => Number(r.date.slice(5, 7)) === m + 1);
      return list.length
        ? `<h3>${name.toUpperCase()}</h3><table>${list.map((r) => `<tr><td width="90">${range(r)}</td><td>${escape(r.title.toUpperCase())}${r.venue ? ` (${escape(r.venue)})` : ''}</td></tr>`).join('')}</table>`
        : '';
    }).join('');
    const html = `<html><meta charset="utf-8"><body><h2 align="center">REFORMED CHURCH IN ZIMBABWE<br>${escape(data.church.toUpperCase())} CONGREGATION<br>NHEVEDZANO ${year}</h2><p align="center">${escape(data.theme)}</p>${body}<p>${escape(data.contacts).replace(/\n/g, '<br>')}</p></body></html>`;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([html], { type: 'application/msword' }));
    link.download = `Nhevedzano_${year}.doc`;
    link.click();
  };

  return (
    <>
      <h1 className="font-serif text-2xl text-navy">Nhevedzano {year}</h1>
      <input className={plain} placeholder="Congregation name" value={data.church} onChange={(e) => setData({ ...data, church: e.target.value })} />
      <label className="block text-base">
        Upload last year’s nhevedzano
        <input className={plain} type="file" accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png,.txt" onChange={(e) => setFile(e.target.files?.[0] || null)} />
      </label>
      <label className="block text-base">
        Year of that copy
        <input className={plain} type="number" value={from} onChange={(e) => setFrom(Number(e.target.value))} />
      </label>
      <button type="button" className={big} disabled={busy || !file} onClick={() => void generate()}>
        {busy ? 'Mirai… / Please wait…' : 'Gadzira / Generate'}
      </button>
      {note && <p role="status">{note}</p>}

      <select className={plain} value="" onChange={(e) => e.target.value && add(e.target.value === 'Other' ? '' : e.target.value)}>
        <option value="">+ Add a programme (no old copy needed)</option>
        {[...COMMON, 'Other'].map((c) => <option key={c}>{c}</option>)}
      </select>

      {data.rows.map((r, i) => (
        <div key={i} className="space-y-1 rounded-xl border border-line bg-surface p-2">
          <input className={plain} aria-label="Programme" placeholder="Programme" value={r.title} onChange={(e) => edit(i, { title: e.target.value })} />
          <div className="flex gap-1">
            <input className={plain} aria-label="Start date" type="date" value={r.date} onChange={(e) => e.target.value && edit(i, { date: e.target.value, end: '' })} />
            <button type="button" className="px-3" aria-label="Remove" onClick={() => setData((d) => ({ ...d, rows: d.rows.filter((_, j) => j !== i) }))}>✕</button>
          </div>
          <input className={plain} aria-label="Venue" placeholder="Venue" value={r.venue} onChange={(e) => edit(i, { venue: e.target.value })} />
          {clash(r) && <p className="text-crimson">Same date as national: {clash(r)}</p>}
        </div>
      ))}

      <input className={plain} placeholder="Theme and verse" value={data.theme} onChange={(e) => setData({ ...data, theme: e.target.value })} />
      <textarea className={plain} rows={3} placeholder="Contacts (optional)" value={data.contacts} onChange={(e) => setData({ ...data, contacts: e.target.value })} />
      <button type="button" className={big} disabled={!all.length} onClick={download}>Download ({all.length} dates)</button>
    </>
  );
}
