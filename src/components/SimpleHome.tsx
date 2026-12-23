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
// National Master Programme 2027: start|end|title. Replace this list each year.
const MASTER_YEAR = 2027;
const MASTER = `01-01|01-10|Minamato yegore idzva
01-29||BoG MThC
01-30||Licensing Ceremony and Mass Ordination
02-03|02-04|Vungano yaVabati veShoko
02-12|02-14|Refresher Course (vanamai)
02-10|03-26|Mazuva okurangarira kutambura kwaJesu
02-19|02-20|Capacity Building Workshop (Congregations)
02-26||Komiti yeSinodhi
03-01||Zuva guru ramadzimai
03-26|03-29|Easter Holiday
03-26|03-29|Musangano waVarwi vaKristu
04-07||Board of Governors MThC
04-15|04-18|Sungano yevasikana National
04-24||Matare Rangano Huru
04-30|05-01|Sungano yeVarume National
05-06||Kukwira kwaJesu kudenga (Ascension Day)
05-06|05-16|Minamato yePentecosta
05-16||Zuva rePentecosta
06-20||RCU Day
06-24|06-27|Sungano yeVakomana National
06-01|08-31|Mwedzi yaMatapona (Maruwa)
07-03||R/H Music Festival
07-09|07-11|Couples Conference National
07-16||Komiti yeSinodhi
07-25||Evangelism Sunday
08-10|08-16|National Evangelism
08-19|08-22|Sungano yemadzimai National
09-09||Kuvambwa kweRCZ
09-15|09-16|Board of Governors (MThC)
09-25||National Music Festival (Youth and Sunday School)
10-03|10-10|Family Week
10-22||RCU Graduation
10-31||Reformation Day
11-01|12-31|Mwedzi yaMatapona (Madhorobheni)
11-19||Komiti yeSinodhi
11-19|11-21|Misangano yevana veSunday School
12-03|12-05|Spiritual Workers & Spouses Conference
12-09|12-12|Chiedza Chenyika National Conference
12-25||Kuberekwa kwaJesu`.split('\n').map((line) => {
  const [start, end, title] = line.split('|');
  return { date: `${MASTER_YEAR}-${start}`, end: end ? `${MASTER_YEAR}-${end}` : '', title, venue: '' };
});
// Programmes on an old copy that the master already covers.
const NATIONAL = /national|synod|sinodh|board of g|\bbog\b|mthc|rcu|licen[cs]|yegore idzva|ungano ya? ?v?[ae]?vabati|ungano yevabati|refresher|kutambura|zuva ?guru|easter holiday|kukwira|pente[ck]o|mwedzi ya? ?[mt]atapona|music festival|couples conference|evangelism sunday|kuvamb|family week|reformation|spiritual work|kuberekwa/i;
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
const short = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)}`;
const range = (r: Row) => {
  if (!r.end || r.end === r.date) return r.date.slice(8);
  return r.end.slice(5, 7) === r.date.slice(5, 7) ? `${r.date.slice(8)} - ${r.end.slice(8)}` : `${short(r.date)} - ${short(r.end)}`;
};

// Usual timing: [name, months, week (5 = last), weekday (0 = Sunday), days]. Pastors can change any date.
const EVERY = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const USUAL: Array<[string, number[], number, number, number]> = [
  ['Finance meeting', EVERY, 1, 6, 1],
  ['Katikasi', EVERY, 4, 6, 1],
  ['Big Sunday', EVERY, 5, 0, 1],
  ['Dare', [1, 6, 10], 3, 6, 1],
  ['Pfigamwedzi', [3, 7, 10], 5, 6, 1],
  ['Sungano yemadzimai', [2], 4, 5, 3],
  ['Sungano yevarume', [3], 3, 5, 3],
  ['Sungano yevasikana', [9], 2, 5, 3],
  ['Sungano yevakomana', [9], 3, 5, 3],
  ['Chirairo', [4, 7, 11], 2, 5, 3],
];

function Pastor({ year, events }: Props) {
  const [ticked, setTicked] = useState<string[]>([]);
  const key = `nhevedzano-v2-${year}`;
  const [data, setData] = useState<{ church: string; theme: string; contacts: string; rows: Row[] }>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) return JSON.parse(saved);
    } catch { /* start fresh */ }
    return { church: '', theme: '', contacts: '', rows: [] };
  });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(data)); } catch { /* not saved */ }
  }, [key, data]);

  const builtIn = year === MASTER_YEAR;
  // The built-in master replaces uploaded national events, so nothing shows twice.
  const official: Row[] = [
    ...(builtIn ? MASTER : []),
    ...events
      .filter((e) => (e.level === 'rh' || (!builtIn && e.level === 'national')) && e.status !== 'Cancelled' && e.startDate.startsWith(`${year}-`))
      .map((e) => ({ date: e.startDate, end: e.endDate, title: e.title, venue: e.venue || '' })),
  ];

  const generate = async (file: File) => {
    // The old copy's year comes from its file name; otherwise it is last year.
    const named = Number(file.name.match(/20\d\d/)?.[0]);
    const from = named && named < year ? named : year - 1;
    setBusy(true);
    setNote('');
    try {
      let local = data.rows;
      {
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
          .filter((e) => !official.length || !NATIONAL.test(e.title))
          // No Rangano Huru conferences in 2027; committee meetings still stay.
          .filter((e) => !builtIn || !/r\/h|rangano huru/i.test(e.title) || /komiti|committee/i.test(e.title))
          .filter((e) => !official.some((o) => clean(o.title) === clean(e.title)))
          .map((e) => {
            const start = move(e.startDate, e.title, from, year);
            const length = e.endDate ? Math.max(0, Date.parse(e.endDate) - Date.parse(e.startDate)) : 0;
            return { date: iso(start), end: iso(start + Math.min(length, 100 * DAY)), title: e.title, venue: e.venue || '' };
          });
      }
      setData((d) => ({ ...d, rows: local }));
      setNote(local.length
        ? `✅ Done! ${local.length} of your church programmes were added. Check them below, then Download.`
        : '⚠️ No church programmes were found in that file. Try another copy, or add them by hand.');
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
    official.find((o) => {
      const end = o.end || o.date;
      // Seasons such as Lent or Matapona are not clashes.
      return Date.parse(end) - Date.parse(o.date) < 10 * DAY && r.date <= end && (r.end || r.date) >= o.date;
    })?.title;

  const all: Row[] = [
    ...official,
    ...data.rows,
  ].sort((a, b) => a.date.localeCompare(b.date));

  const fill = () => {
    const added: Row[] = USUAL.filter(([name]) => ticked.includes(name)).flatMap(([name, months, week, weekday, length]) =>
      months.map((m) => {
        const first = 1 + ((weekday - new Date(Date.UTC(year, m - 1, 1)).getUTCDay() + 7) % 7);
        const days = new Date(Date.UTC(year, m, 0)).getUTCDate();
        const weeks = [0, 1, 2, 3, 4].map((n) => first + n * 7).filter((d) => d <= days);
        const usual = Math.min(week, weeks.length) - 1;
        const make = (day: number): Row => {
          const start = Date.UTC(year, m - 1, day);
          return { date: iso(start), end: iso(start + (length - 1) * DAY), title: name, venue: '' };
        };
        // Use the usual week, or the nearest one without a national date.
        const free = [...weeks].sort((a, b) => Math.abs(a - weeks[usual]) - Math.abs(b - weeks[usual])).find((d) => !clash(make(d)));
        return make(free ?? weeks[usual]);
      }));
    setData((d) => ({ ...d, rows: [...d.rows.filter((r) => !ticked.includes(r.title)), ...added].sort((a, b) => a.date.localeCompare(b.date)) }));
    setNote(`✅ Done! ${added.length} dates were added. Check them below, change venues, then Download.`);
  };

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
      {busy ? (
        <div role="status" className="rounded-xl bg-navy p-6 text-center text-lg text-white">
          <p className="animate-pulse text-3xl">⏳</p>
          <p className="font-semibold">Mirai… Reading your old nhevedzano.</p>
          <p>This may take a minute or two. Keep this page open.</p>
        </div>
      ) : (
        <label className={`${big} block cursor-pointer text-center`}>
          📄 Choose last year’s nhevedzano
          <input
            className="sr-only"
            type="file"
            accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png,.txt"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void generate(file);
            }}
          />
        </label>
      )}
      <p className="text-center text-base">National dates are already included.</p>
      <details className="rounded-xl border border-line-strong bg-surface p-3">
        <summary className="cursor-pointer text-lg font-semibold">✅ I have no old copy</summary>
        <p className="py-2">Tick what your church does.</p>
        {USUAL.map(([name]) => (
          <label key={name} className="flex items-center gap-3 py-2 text-lg">
            <input
              type="checkbox"
              className="h-6 w-6"
              checked={ticked.includes(name)}
              onChange={(e) => setTicked((t) => (e.target.checked ? [...t, name] : t.filter((x) => x !== name)))}
            />
            {name}
          </label>
        ))}
        <button type="button" className={big} disabled={!ticked.length} onClick={fill}>Fill my calendar</button>
      </details>
      {note && <p role="status" className="text-lg font-semibold">{note}</p>}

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
      <button type="button" className={big} disabled={busy || !all.length} onClick={download}>⬇️ Download my nhevedzano</button>
    </>
  );
}
