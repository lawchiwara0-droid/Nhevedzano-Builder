import {
  AuditLog,
  Congregation,
  EVENT_SOURCE_LABELS,
  FLEXIBILITY_LABELS,
  FULL_MONTH_NAMES,
  LEVEL_LABELS,
  OrganizationSettings,
  ProgrammeEvent,
  RanganoHuru,
  ReportType,
} from '../types/programme';
import {
  eventSpansMonth,
  formatDateRange,
  formatTimestamp,
  sortEvents,
} from '../utils/programmeUtils';

interface PrintReportSheetProps {
  settings: OrganizationSettings | null;
  reportType: ReportType;
  events: ProgrammeEvent[];
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  auditLogs: AuditLog[];
}

export function PrintReportSheet({
  settings,
  reportType,
  events,
  ranganoHuru,
  congregations,
  auditLogs,
}: PrintReportSheetProps) {
  const year = settings?.programmeYear || 2027;
  const printedOn = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const rhMap = new Map(ranganoHuru.map((r) => [r.id, r.name]));
  const congMap = new Map(congregations.map((c) => [c.id, c.name]));

  const filteredEvents = sortEvents(
    reportType === 'national'
      ? events.filter((e) => e.level === 'national')
      : reportType === 'rh'
        ? events.filter((e) => e.level === 'rh')
        : reportType === 'congregation'
          ? events.filter((e) => e.level === 'congregation')
          : reportType === 'nhevedzano'
            ? events.filter(
                (e) => e.status !== 'Cancelled' && e.startDate.startsWith(`${year}-`)
              )
            : events
  );

  const nhevedzanoMonths = new Map<string, ProgrammeEvent[]>();
  if (reportType === 'nhevedzano') {
    for (const evt of filteredEvents) {
      const mKey = evt.startDate.slice(5, 7);
      const list = nhevedzanoMonths.get(mKey) || [];
      list.push(evt);
      nhevedzanoMonths.set(mKey, list);
    }
  }

  return (
    <div className="print-only font-sans text-black">
      <div className="pb-3 border-b-2 border-navy">
        <div className="text-[10px] uppercase tracking-[0.14em] text-neutral-600">
          {settings?.nationalBodyName || settings?.orgName || 'Reformed Church International'}
        </div>
        <h1 className="mt-1 font-serif text-2xl font-semibold">
          {settings?.orgName || 'RCI Programme'} — Annual Programme {year}
        </h1>
        <p className="text-xs text-neutral-700 mt-0.5">
          Report: {reportType.toUpperCase()} · Printed {printedOn}
          {settings?.motto ? ` · "${settings.motto}"` : ''}
        </p>
      </div>

      {reportType === 'monthly' ? (
        <table className="w-full mt-5 border-collapse text-xs">
          <thead>
            <tr className="border-b border-neutral-400">
              <th className="py-2 text-left">Month</th>
              <th className="py-2 text-right">National</th>
              <th className="py-2 text-right">Rangano Huru</th>
              <th className="py-2 text-right">Congregation</th>
              <th className="py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {FULL_MONTH_NAMES.map((m, idx) => {
              const list = events.filter(
                (e) => e.status !== 'Cancelled' && eventSpansMonth(e, year, idx)
              );
              return (
                <tr key={m} className="border-b border-neutral-200">
                  <td className="py-1.5">{m} {year}</td>
                  <td className="py-1.5 text-right">{list.filter((e) => e.level === 'national').length}</td>
                  <td className="py-1.5 text-right">{list.filter((e) => e.level === 'rh').length}</td>
                  <td className="py-1.5 text-right">{list.filter((e) => e.level === 'congregation').length}</td>
                  <td className="py-1.5 text-right font-semibold">{list.length}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : reportType === 'changes' ? (
        <ul className="mt-5 space-y-2 text-xs">
          {auditLogs.map((l) => (
            <li key={l.id} className="py-1.5 border-b border-neutral-200">
              <div className="flex justify-between gap-4">
                <strong>[{LEVEL_LABELS[l.level]}] {l.eventTitle}</strong>
                <span>{formatTimestamp(l.createdAt)}</span>
              </div>
              <div>{l.summary} — {l.actorName}</div>
            </li>
          ))}
        </ul>
      ) : reportType === 'nhevedzano' ? (
        <div className="mt-5 space-y-5">
          {Array.from(nhevedzanoMonths.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([mKey, monthEvents]) => {
              const mIdx = Math.max(0, Math.min(11, Number(mKey) - 1));
              return (
                <section key={mKey}>
                  <h2 className="font-serif text-base font-semibold border-b border-neutral-400 pb-1">
                    {FULL_MONTH_NAMES[mIdx]} {year} ({monthEvents.length})
                  </h2>
                  <table className="w-full mt-1.5 border-collapse text-[11px]">
                    <tbody>
                      {monthEvents.map((e) => (
                        <tr key={e.id} className="border-b border-neutral-200 align-top">
                          <td className="py-1.5 pr-3 font-mono whitespace-nowrap w-32">
                            {formatDateRange(e.startDate, e.endDate)}
                          </td>
                          <td className="py-1.5 pr-3">
                            <strong>{e.title}</strong>
                            {e.venue ? ` · ${e.venue}` : ''}
                            {e.organisingBody ? ` · ${e.organisingBody}` : ''}
                            {e.leagueName ? ` · ${e.leagueName}` : ''}
                          </td>
                          <td className="py-1.5 pr-3 whitespace-nowrap text-neutral-700">
                            {LEVEL_LABELS[e.level]}
                            {e.sourceType && e.sourceType !== 'manual'
                              ? ` (${EVENT_SOURCE_LABELS[e.sourceType]})`
                              : ''}
                          </td>
                          <td className="py-1.5 whitespace-nowrap text-right">{e.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              );
            })}
          {nhevedzanoMonths.size === 0 && (
            <p className="text-xs text-neutral-600 mt-4">
              No active events scheduled for {year}.
            </p>
          )}
        </div>
      ) : (
        <table className="w-full mt-5 border-collapse text-[11px]">
          <thead>
            <tr className="border-b border-neutral-400">
              <th className="py-2 text-left">Dates</th>
              <th className="py-2 text-left">Level</th>
              <th className="py-2 text-left">Event & Details</th>
              <th className="py-2 text-left">Flexibility</th>
              <th className="py-2 text-left">Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredEvents.map((e) => (
              <tr key={e.id} className="border-b border-neutral-200 align-top">
                <td className="py-1.5 pr-3 font-mono whitespace-nowrap">
                  {formatDateRange(e.startDate, e.endDate)}
                </td>
                <td className="py-1.5 pr-3 whitespace-nowrap">
                  {LEVEL_LABELS[e.level]}
                  {e.level === 'rh' && rhMap.get(e.rhId) ? ` (${rhMap.get(e.rhId)})` : ''}
                  {e.level === 'congregation' && congMap.get(e.congregationId) ? ` (${congMap.get(e.congregationId)})` : ''}
                </td>
                <td className="py-1.5 pr-3">
                  <strong>{e.title}</strong>
                  {e.venue ? ` · ${e.venue}` : ''}
                  {e.responsiblePerson ? ` · ${e.responsiblePerson}` : ''}
                </td>
                <td className="py-1.5 pr-3">{FLEXIBILITY_LABELS[e.flexibility || 'preferred']}</td>
                <td className="py-1.5">{e.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <footer className="mt-8 pt-3 border-t border-neutral-300 flex items-center justify-between text-[10px] text-neutral-600">
        <span>&copy; 2026 | By Lawson Chiwara</span>
        <span>RCI Congregational Annual Programme Planner · Printed {printedOn}</span>
      </footer>
    </div>
  );
}
