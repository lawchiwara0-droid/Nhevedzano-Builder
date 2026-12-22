import { useMemo, useState } from 'react';
import { Calendar, Download, FileSpreadsheet, Printer } from 'lucide-react';
import {
  AuditLog,
  Congregation,
  FLEXIBILITY_LABELS,
  FULL_MONTH_NAMES,
  LEVEL_LABELS,
  ProgrammeEvent,
  RanganoHuru,
  ReportType,
  UserProfile,
} from '../types/programme';
import {
  eventSpansMonth,
  exportEventsToCsv,
  exportEventsToIcs,
  formatDateRange,
  formatTimestamp,
  levelBadgeClasses,
  sortEvents,
  statusTextColor,
} from '../utils/programmeUtils';

interface ReportsViewProps {
  year: number;
  profile: UserProfile;
  events: ProgrammeEvent[];
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  auditLogs: AuditLog[];
  onPrintReport: (reportType: ReportType) => void;
}

const REPORT_OPTIONS: Array<{ key: ReportType; label: string; description: string }> = [
  { key: 'national', label: 'National annual report', description: 'Official National Master Programme entries.' },
  { key: 'rh', label: 'Rangano Huru report', description: 'Regional annual programme activities.' },
  { key: 'congregation', label: 'Congregational report', description: 'Local congregation annual programmes.' },
  { key: 'monthly', label: 'Monthly summary', description: 'Month-by-month counts across all levels.' },
  { key: 'upcoming', label: 'Upcoming activities', description: 'Chronological schedule of forthcoming events.' },
  { key: 'changes', label: 'Programme change report', description: 'Immutable audit history of edits, publications, and reschedules.' },
];

export function ReportsView({
  year,
  profile,
  events,
  ranganoHuru,
  congregations,
  auditLogs,
  onPrintReport,
}: ReportsViewProps) {
  const [reportType, setReportType] = useState<ReportType>('national');
  const [selectedRhId, setSelectedRhId] = useState('');
  const [selectedCongId, setSelectedCongId] = useState('');

  const rhMap = useMemo(() => new Map(ranganoHuru.map((r) => [r.id, r.name])), [ranganoHuru]);
  const congMap = useMemo(() => new Map(congregations.map((c) => [c.id, c.name])), [congregations]);

  const reportEvents = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    let pool = events;
    if (reportType === 'national') pool = events.filter((e) => e.level === 'national');
    else if (reportType === 'rh') {
      pool = events.filter(
        (e) => e.level === 'rh' && (!selectedRhId || e.rhId === selectedRhId)
      );
    } else if (reportType === 'congregation') {
      pool = events.filter(
        (e) =>
          e.level === 'congregation' &&
          (!selectedRhId || e.rhId === selectedRhId) &&
          (!selectedCongId || e.congregationId === selectedCongId)
      );
    } else if (reportType === 'upcoming') {
      pool = events.filter(
        (e) => e.status !== 'Cancelled' && (e.endDate || e.startDate) >= today
      );
    }
    return sortEvents(pool);
  }, [events, reportType, selectedRhId, selectedCongId]);

  const monthlySummary = useMemo(() => {
    return FULL_MONTH_NAMES.map((name, idx) => {
      const monthEvents = events.filter(
        (e) => e.status !== 'Cancelled' && eventSpansMonth(e, year, idx)
      );
      return {
        month: name,
        national: monthEvents.filter((e) => e.level === 'national').length,
        rh: monthEvents.filter((e) => e.level === 'rh').length,
        congregation: monthEvents.filter((e) => e.level === 'congregation').length,
        total: monthEvents.length,
      };
    });
  }, [events, year]);

  const handleExportCsv = () => {
    if (reportType === 'monthly') {
      const rows = [
        ['Month', 'National', 'Rangano Huru', 'Congregation', 'Total'].join(','),
        ...monthlySummary.map((r) => [r.month, r.national, r.rh, r.congregation, r.total].join(',')),
      ];
      const blob = new Blob([rows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `RCI-Monthly-Summary-${year}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }

    if (reportType === 'changes') {
      const esc = (s: string) => `"${String(s || '').replace(/"/g, '""')}"`;
      const rows = [
        ['Timestamp', 'Level', 'Event', 'Action', 'Actor', 'Summary'].join(','),
        ...auditLogs.map((l) =>
          [
            esc(formatTimestamp(l.createdAt)),
            esc(LEVEL_LABELS[l.level]),
            esc(l.eventTitle),
            esc(l.action),
            esc(l.actorName),
            esc(l.summary),
          ].join(',')
        ),
      ];
      const blob = new Blob([rows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `RCI-Change-History-${year}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }

    exportEventsToCsv(reportEvents, `RCI-${reportType}-report-${year}.csv`);
  };

  return (
    <div className="space-y-6">
      <header className="pb-5 border-b border-line flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-gold-deep uppercase tracking-[0.12em]">
            Reporting & Distribution
          </p>
          <h1 className="mt-1.5 font-serif text-3xl font-semibold text-ink tracking-tight">
            Reports & Exports
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Generate programme reports, monthly summaries, and audit histories. Export to spreadsheet (CSV), calendar (.ics), or print/PDF.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          {reportType !== 'monthly' && reportType !== 'changes' && (
            <button
              type="button"
              onClick={() =>
                exportEventsToIcs(
                  reportEvents,
                  `RCI ${
                    reportType === 'upcoming'
                      ? 'Upcoming'
                      : reportType === 'nhevedzano'
                        ? 'Nhevedzano'
                        : LEVEL_LABELS[reportType]
                  } ${year}`,
                  `RCI-${reportType}-${year}.ics`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export .ics</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onPrintReport(reportType)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Print / PDF</span>
          </button>
        </div>
      </header>

      {/* Report Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {REPORT_OPTIONS.filter((r) => !(r.key === 'changes' && profile.role === 'member')).map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => setReportType(opt.key)}
            className={`p-4 text-left rounded-xl border transition-colors cursor-pointer ${
              reportType === opt.key
                ? 'bg-navy text-white border-navy'
                : 'bg-surface border-line hover:border-navy/40 text-ink'
            }`}
          >
            <div className="text-sm font-semibold">{opt.label}</div>
            <div
              className={`mt-1 text-xs ${
                reportType === opt.key ? 'text-white/75' : 'text-ink-muted'
              }`}
            >
              {opt.description}
            </div>
          </button>
        ))}
      </div>

      {/* Scope Filters */}
      {(reportType === 'rh' || reportType === 'congregation') && (
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedRhId}
            onChange={(e) => {
              setSelectedRhId(e.target.value);
              setSelectedCongId('');
            }}
            aria-label="Filter by Rangano Huru"
            className="px-3 py-2 text-xs bg-surface border border-line-strong rounded-lg"
          >
            <option value="">All Rangano Huru units</option>
            {ranganoHuru.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
          {reportType === 'congregation' && (
            <select
              value={selectedCongId}
              onChange={(e) => setSelectedCongId(e.target.value)}
              aria-label="Filter by Congregation"
              className="px-3 py-2 text-xs bg-surface border border-line-strong rounded-lg"
            >
              <option value="">All congregations</option>
              {congregations
                .filter((c) => !selectedRhId || c.rhId === selectedRhId)
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
          )}
        </div>
      )}

      {/* Report Body */}
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        {reportType === 'monthly' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-surface-subtle/70 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="py-3 px-5">Month</th>
                  <th className="py-3 px-5 text-right">National</th>
                  <th className="py-3 px-5 text-right">Rangano Huru</th>
                  <th className="py-3 px-5 text-right">Congregation</th>
                  <th className="py-3 px-5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {monthlySummary.map((row) => (
                  <tr key={row.month} className="hover:bg-canvas/50">
                    <td className="py-3 px-5 font-medium text-ink">{row.month} {year}</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-navy">{row.national}</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-gold-deep">{row.rh}</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-cong">{row.congregation}</td>
                    <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums text-ink">{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'changes' && (
          auditLogs.length > 0 ? (
            <ul className="divide-y divide-line">
              {auditLogs.map((l) => (
                <li key={l.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 text-[10px] font-semibold rounded ${levelBadgeClasses(l.level)}`}>
                        {LEVEL_LABELS[l.level]}
                      </span>
                      <span className="font-semibold text-ink uppercase tracking-wide text-[10px]">
                        {l.action}
                      </span>
                    </div>
                    <div className="mt-1 text-sm text-ink">{l.summary}</div>
                    <div className="mt-0.5 text-ink-muted">By {l.actorName}</div>
                  </div>
                  <div className="font-mono text-ink-subtle shrink-0">
                    {formatTimestamp(l.createdAt)}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-12 text-center text-sm text-ink-muted">
              No programme changes recorded yet.
            </p>
          )
        )}

        {reportType !== 'monthly' && reportType !== 'changes' && (
          reportEvents.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-surface-subtle/70 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Event</th>
                    <th className="py-3 px-4">Unit</th>
                    <th className="py-3 px-4">Flexibility</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {reportEvents.map((e) => (
                    <tr key={e.id} className="hover:bg-canvas/40">
                      <td className="py-3 px-4 font-mono text-xs text-ink-muted whitespace-nowrap tabular-nums">
                        {formatDateRange(e.startDate, e.endDate)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-ink">{e.title}</div>
                        <div className="text-xs text-ink-muted">
                          {e.venue || '—'}
                          {e.responsiblePerson ? ` · ${e.responsiblePerson}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-muted">
                        {e.level === 'national'
                          ? 'National'
                          : e.level === 'rh'
                            ? rhMap.get(e.rhId) || 'Rangano Huru'
                            : congMap.get(e.congregationId) || 'Congregation'}
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-muted">
                        {FLEXIBILITY_LABELS[e.flexibility || 'preferred']}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`text-xs font-semibold ${statusTextColor(e.status)}`}>
                          {e.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 px-6 text-center text-sm text-ink-muted flex flex-col items-center gap-2">
              <Download className="w-6 h-6 text-ink-subtle" aria-hidden="true" />
              <span>No events available for this report selection.</span>
            </div>
          )
        )}
      </div>
    </div>
  );
}
