import { FormEvent, useEffect, useState } from 'react';
import { Building2, Check, Landmark, Plus, Trash2, Users } from 'lucide-react';
import {
  Congregation,
  OrganizationSettings,
  ROLE_LABELS,
  RanganoHuru,
  UserProfile,
  UserRole,
} from '../types/programme';

interface AdminSetupViewProps {
  profile: UserProfile;
  settings: OrganizationSettings | null;
  ranganoHuru: RanganoHuru[];
  congregations: Congregation[];
  allUsers: UserProfile[];
  onSaveSettings: (
    next: Omit<OrganizationSettings, 'updatedAt' | 'updatedByUid'>
  ) => Promise<void>;
  onCreateRh: (input: { name: string; code: string; region: string; leaderName: string }) => Promise<void>;
  onDeleteRh: (id: string) => Promise<void>;
  onCreateCongregation: (input: {
    name: string;
    rhId: string;
    code: string;
    address: string;
    pastorName: string;
  }) => Promise<void>;
  onDeleteCongregation: (id: string) => Promise<void>;
  onUpdateUserRole: (
    uid: string,
    updates: { role: UserRole; rhId: string; congregationId: string; displayName: string }
  ) => Promise<void>;
}

export function AdminSetupView({
  profile,
  settings,
  ranganoHuru,
  congregations,
  allUsers,
  onSaveSettings,
  onCreateRh,
  onDeleteRh,
  onCreateCongregation,
  onDeleteCongregation,
  onUpdateUserRole,
}: AdminSetupViewProps) {
  const isNational = profile.role === 'national_admin';

  // Org settings state
  const [orgName, setOrgName] = useState(settings?.orgName || '');
  const [nationalBodyName, setNationalBodyName] = useState(settings?.nationalBodyName || '');
  const [programmeYear, setProgrammeYear] = useState(settings?.programmeYear || 2027);
  const [motto, setMotto] = useState(settings?.motto || '');
  const [contactEmail, setContactEmail] = useState(settings?.contactEmail || '');
  const [allowPublicLinks, setAllowPublicLinks] = useState(settings?.allowPublicLinks ?? true);
  const [savingOrg, setSavingOrg] = useState(false);

  // Add RH form
  const [rhName, setRhName] = useState('');
  const [rhCode, setRhCode] = useState('');
  const [rhRegion, setRhRegion] = useState('');
  const [rhLeader, setRhLeader] = useState('');

  // Add Congregation form
  const [congName, setCongName] = useState('');
  const [congRhId, setCongRhId] = useState(profile.rhId || '');
  const [congCode, setCongCode] = useState('');
  const [congAddress, setCongAddress] = useState('');
  const [congPastor, setCongPastor] = useState('');

  // Local role edits
  const [userDrafts, setUserDrafts] = useState<
    Record<string, { role: UserRole; rhId: string; congregationId: string }>
  >({});

  useEffect(() => {
    setOrgName(settings?.orgName || '');
    setNationalBodyName(settings?.nationalBodyName || '');
    setProgrammeYear(settings?.programmeYear || 2027);
    setMotto(settings?.motto || '');
    setContactEmail(settings?.contactEmail || '');
    setAllowPublicLinks(settings?.allowPublicLinks ?? true);
  }, [settings]);

  useEffect(() => {
    if (!congRhId && ranganoHuru.length > 0) {
      setCongRhId(profile.rhId || ranganoHuru[0].id);
    }
  }, [ranganoHuru, congRhId, profile.rhId]);

  const handleSaveOrg = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgName.trim()) return;
    setSavingOrg(true);
    try {
      await onSaveSettings({
        orgName,
        nationalBodyName,
        programmeYear: Number(programmeYear) || 2027,
        motto,
        contactEmail,
        allowPublicLinks,
        setupCompleted: true,
        currentNationalVersion: settings?.currentNationalVersion || 0,
        nationalPublishedAt: settings?.nationalPublishedAt || '',
      });
    } finally {
      setSavingOrg(false);
    }
  };

  const handleAddRh = async (e: FormEvent) => {
    e.preventDefault();
    if (!rhName.trim()) return;
    await onCreateRh({ name: rhName, code: rhCode, region: rhRegion, leaderName: rhLeader });
    setRhName('');
    setRhCode('');
    setRhRegion('');
    setRhLeader('');
  };

  const handleAddCong = async (e: FormEvent) => {
    e.preventDefault();
    const targetRh = isNational ? congRhId : profile.rhId;
    if (!congName.trim() || !targetRh) return;
    await onCreateCongregation({
      name: congName,
      rhId: targetRh,
      code: congCode,
      address: congAddress,
      pastorName: congPastor,
    });
    setCongName('');
    setCongCode('');
    setCongAddress('');
    setCongPastor('');
  };

  const inputClass =
    'w-full px-3 py-2 text-sm text-ink bg-canvas/50 border border-line-strong rounded-lg focus:outline-none focus:bg-surface focus:border-navy';
  const labelClass = 'block text-xs font-medium text-ink-muted mb-1';

  return (
    <div className="space-y-8">
      <header className="pb-5 border-b border-line">
        <p className="text-xs font-medium text-gold-deep uppercase tracking-[0.12em]">
          System Setup & Governance
        </p>
        <h1 className="mt-1.5 font-serif text-3xl font-semibold text-ink tracking-tight">
          Administration Console
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Configure organisation details, Rangano Huru units, member congregations, and role-based administrator permissions.
        </p>
      </header>

      {/* 1. Organisation Settings (National Admin) */}
      {isNational && (
        <section className="bg-surface border border-line rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <Landmark className="w-5 h-5 text-navy" aria-hidden="true" />
            <h2 className="font-serif text-xl font-semibold text-ink">
              Organisation & programme settings
            </h2>
          </div>
          <form onSubmit={(e) => void handleSaveOrg(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="org-name" className={labelClass}>Organisation name *</label>
              <input
                id="org-name"
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="Enter official church / denomination name"
                className={inputClass}
                required
              />
            </div>
            <div>
              <label htmlFor="org-body" className={labelClass}>National leadership body</label>
              <input
                id="org-body"
                type="text"
                value={nationalBodyName}
                onChange={(e) => setNationalBodyName(e.target.value)}
                placeholder="e.g. National Synod Office"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="org-year" className={labelClass}>Programme year</label>
              <input
                id="org-year"
                type="number"
                min={2026}
                max={2035}
                value={programmeYear}
                onChange={(e) => setProgrammeYear(Number(e.target.value))}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="org-email" className={labelClass}>Administrative contact email</label>
              <input
                id="org-email"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="office@example.org"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="org-motto" className={labelClass}>Theme / annual motto</label>
              <input
                id="org-motto"
                type="text"
                value={motto}
                onChange={(e) => setMotto(e.target.value)}
                placeholder="Optional annual theme displayed on dashboard and printed reports"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-4 pt-2">
              <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowPublicLinks}
                  onChange={(e) => setAllowPublicLinks(e.target.checked)}
                  className="rounded border-line-strong text-navy focus:ring-navy"
                />
                <span>Allow shareable links for published programmes</span>
              </label>
              <button
                type="submit"
                disabled={savingOrg}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>{savingOrg ? 'Saving...' : 'Save configuration'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* 2. Rangano Huru Units (National Admin) */}
      {isNational && (
        <section className="bg-surface border border-line rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-gold-deep" aria-hidden="true" />
            <h2 className="font-serif text-xl font-semibold text-ink">
              Rangano Huru units ({ranganoHuru.length})
            </h2>
          </div>

          <form onSubmit={(e) => void handleAddRh(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div className="lg:col-span-2">
              <label htmlFor="rh-new-name" className={labelClass}>Rangano Huru name *</label>
              <input
                id="rh-new-name"
                type="text"
                value={rhName}
                onChange={(e) => setRhName(e.target.value)}
                placeholder="Enter Rangano Huru name"
                className={inputClass}
                required
              />
            </div>
            <div>
              <label htmlFor="rh-new-code" className={labelClass}>Code</label>
              <input
                id="rh-new-code"
                type="text"
                value={rhCode}
                onChange={(e) => setRhCode(e.target.value)}
                placeholder="Optional"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="rh-new-leader" className={labelClass}>Leader</label>
              <input
                id="rh-new-leader"
                type="text"
                value={rhLeader}
                onChange={(e) => setRhLeader(e.target.value)}
                placeholder="Optional"
                className={inputClass}
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-navy hover:bg-navy-deep rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add R/H</span>
            </button>
          </form>

          {ranganoHuru.length > 0 ? (
            <ul className="divide-y divide-line border-t border-line">
              {ranganoHuru.map((rh) => (
                <li key={rh.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-ink">
                      {rh.name} {rh.code && <span className="font-mono text-xs text-ink-muted">({rh.code})</span>}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {rh.leaderName || 'Leader not specified'} · Programme v{rh.currentVersion}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteRh(rh.id)}
                    aria-label={`Delete ${rh.name}`}
                    className="p-1.5 text-ink-subtle hover:text-crimson rounded cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-ink-muted">No Rangano Huru units added yet.</p>
          )}
        </section>
      )}

      {/* 3. Member Congregations (National Admin & RH Admin) */}
      <section className="bg-surface border border-line rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Building2 className="w-5 h-5 text-cong" aria-hidden="true" />
          <h2 className="font-serif text-xl font-semibold text-ink">
            Member congregations ({congregations.filter((c) => isNational || c.rhId === profile.rhId).length})
          </h2>
        </div>

        <form onSubmit={(e) => void handleAddCong(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label htmlFor="cg-name" className={labelClass}>Congregation name *</label>
            <input
              id="cg-name"
              type="text"
              value={congName}
              onChange={(e) => setCongName(e.target.value)}
              placeholder="Congregation name"
              className={inputClass}
              required
            />
          </div>
          <div>
            <label htmlFor="cg-rh" className={labelClass}>Parent Rangano Huru *</label>
            <select
              id="cg-rh"
              value={isNational ? congRhId : profile.rhId}
              disabled={!isNational}
              onChange={(e) => setCongRhId(e.target.value)}
              className={`${inputClass} disabled:opacity-70`}
              required
            >
              <option value="">Select R/H</option>
              {ranganoHuru.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cg-pastor" className={labelClass}>Minister / leader</label>
            <input
              id="cg-pastor"
              type="text"
              value={congPastor}
              onChange={(e) => setCongPastor(e.target.value)}
              placeholder="Optional"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="cg-addr" className={labelClass}>Location / address</label>
            <input
              id="cg-addr"
              type="text"
              value={congAddress}
              onChange={(e) => setCongAddress(e.target.value)}
              placeholder="Optional"
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={ranganoHuru.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add congregation</span>
          </button>
        </form>

        {congregations.filter((c) => isNational || c.rhId === profile.rhId).length > 0 ? (
          <ul className="divide-y divide-line border-t border-line">
            {congregations
              .filter((c) => isNational || c.rhId === profile.rhId)
              .map((cg) => {
                const parentRh = ranganoHuru.find((r) => r.id === cg.rhId)?.name || '—';
                return (
                  <li key={cg.id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-ink">{cg.name}</div>
                      <div className="text-xs text-ink-muted">
                        {parentRh} · {cg.pastorName || 'Leader not specified'} · v{cg.currentVersion}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteCongregation(cg.id)}
                      aria-label={`Delete ${cg.name}`}
                      className="p-1.5 text-ink-subtle hover:text-crimson rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                );
              })}
          </ul>
        ) : (
          <p className="text-xs text-ink-muted">
            {ranganoHuru.length === 0
              ? 'Add at least one Rangano Huru unit above before creating member congregations.'
              : 'No member congregations added yet.'}
          </p>
        )}
      </section>

      {/* 4. User Role & Permission Management (National Admin) */}
      {isNational && (
        <section className="bg-surface border border-line rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">
              User role & permission management ({allUsers.length})
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              Assign administrative roles and organisational scopes. Users automatically appear here after signing in with Google.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-surface-subtle/70 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="py-2.5 px-3">User</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Rangano Huru</th>
                  <th className="py-2.5 px-3">Congregation</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {allUsers.map((u) => {
                  const draft = userDrafts[u.uid] || {
                    role: u.role,
                    rhId: u.rhId,
                    congregationId: u.congregationId,
                  };
                  const dirty =
                    draft.role !== u.role ||
                    draft.rhId !== u.rhId ||
                    draft.congregationId !== u.congregationId;

                  return (
                    <tr key={u.uid}>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-ink text-xs">{u.displayName}</div>
                        <div className="text-[11px] font-mono text-ink-muted">{u.email || u.uid}</div>
                      </td>
                      <td className="py-3 px-3">
                        <select
                          value={draft.role}
                          onChange={(e) =>
                            setUserDrafts((prev) => ({
                              ...prev,
                              [u.uid]: {
                                ...draft,
                                role: e.target.value as UserRole,
                              },
                            }))
                          }
                          aria-label={`Role for ${u.displayName}`}
                          className="px-2 py-1.5 text-xs bg-surface border border-line-strong rounded-md"
                        >
                          {(Object.keys(ROLE_LABELS) as UserRole[]).map((rk) => (
                            <option key={rk} value={rk}>{ROLE_LABELS[rk]}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3">
                        <select
                          value={draft.rhId}
                          disabled={draft.role === 'national_admin' || draft.role === 'member'}
                          onChange={(e) =>
                            setUserDrafts((prev) => ({
                              ...prev,
                              [u.uid]: {
                                ...draft,
                                rhId: e.target.value,
                                congregationId: '',
                              },
                            }))
                          }
                          className="px-2 py-1.5 text-xs bg-surface border border-line-strong rounded-md disabled:opacity-40"
                        >
                          <option value="">None</option>
                          {ranganoHuru.map((r) => (
                            <option key={r.id} value={r.id}>{r.name}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3">
                        <select
                          value={draft.congregationId}
                          disabled={draft.role !== 'congregation_admin'}
                          onChange={(e) =>
                            setUserDrafts((prev) => ({
                              ...prev,
                              [u.uid]: { ...draft, congregationId: e.target.value },
                            }))
                          }
                          className="px-2 py-1.5 text-xs bg-surface border border-line-strong rounded-md disabled:opacity-40"
                        >
                          <option value="">None</option>
                          {congregations
                            .filter((c) => !draft.rhId || c.rhId === draft.rhId)
                            .map((c) => (
                              <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </select>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          disabled={!dirty}
                          onClick={() =>
                            void onUpdateUserRole(u.uid, {
                              role: draft.role,
                              rhId: draft.rhId,
                              congregationId: draft.congregationId,
                              displayName: u.displayName,
                            })
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-35 rounded-md cursor-pointer"
                        >
                          Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
