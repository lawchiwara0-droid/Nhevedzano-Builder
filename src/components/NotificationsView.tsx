import { FormEvent, useState } from 'react';
import { Bell, CheckCheck, Megaphone, Plus, Trash2 } from 'lucide-react';
import {
  Announcement,
  LEVEL_LABELS,
  NotificationRecord,
  ProgrammeLevel,
  UserProfile,
} from '../types/programme';
import {
  formatTimestamp,
  levelBadgeClasses,
} from '../utils/programmeUtils';

interface NotificationsViewProps {
  profile: UserProfile;
  notifications: NotificationRecord[];
  readIds: Set<string>;
  announcements: Announcement[];
  onMarkRead: (notificationId: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onCreateAnnouncement: (input: {
    title: string;
    body: string;
    level: ProgrammeLevel;
    rhId: string;
    congregationId: string;
    priority: 'normal' | 'important';
  }) => Promise<void>;
  onDeleteAnnouncement: (id: string) => Promise<void>;
}

export function NotificationsView({
  profile,
  notifications,
  readIds,
  announcements,
  onMarkRead,
  onMarkAllRead,
  onCreateAnnouncement,
  onDeleteAnnouncement,
}: NotificationsViewProps) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<'normal' | 'important'>('normal');
  const [submitting, setSubmitting] = useState(false);

  const canPost = profile.role !== 'member';
  const defaultLevel: ProgrammeLevel =
    profile.role === 'national_admin'
      ? 'national'
      : profile.role === 'rh_admin'
        ? 'rh'
        : 'congregation';

  const unreadCount = notifications.filter((n) => !readIds.has(n.id)).length;

  const handlePost = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSubmitting(true);
    try {
      await onCreateAnnouncement({
        title,
        body,
        level: defaultLevel,
        rhId: defaultLevel === 'national' ? '' : profile.rhId,
        congregationId: defaultLevel === 'congregation' ? profile.congregationId : '',
        priority,
      });
      setTitle('');
      setBody('');
      setPriority('normal');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Notification Centre */}
      <section className="lg:col-span-7 bg-surface border border-line rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-navy" aria-hidden="true" />
            <h2 className="font-serif text-xl font-semibold text-ink">
              Programme update notifications
            </h2>
            {unreadCount > 0 && (
              <span className="text-xs font-mono font-semibold text-gold-deep bg-gold-tint px-2 py-0.5 rounded">
                {unreadCount} unread
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void onMarkAllRead()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-navy hover:underline cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {notifications.length > 0 ? (
          <ul className="divide-y divide-line">
            {notifications.map((n) => {
              const isRead = readIds.has(n.id);
              return (
                <li
                  key={n.id}
                  className={`py-4 flex items-start justify-between gap-4 ${
                    isRead ? 'opacity-75' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded ${levelBadgeClasses(n.sourceLevel)}`}
                      >
                        {LEVEL_LABELS[n.sourceLevel]}
                      </span>
                      <span className="text-[11px] font-medium text-ink-muted capitalize">
                        {n.changeType}
                      </span>
                      {!isRead && (
                        <span className="text-[11px] font-semibold text-gold-deep">
                          · New
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-sm font-semibold text-ink">
                      {n.eventTitle}
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted leading-relaxed">
                      {n.message}
                    </p>
                    <div className="mt-1 text-[11px] font-mono text-ink-subtle">
                      {n.createdByName} · {formatTimestamp(n.createdAt)}
                    </div>
                  </div>
                  {!isRead && (
                    <button
                      type="button"
                      onClick={() => void onMarkRead(n.id)}
                      className="text-xs font-medium text-navy hover:underline shrink-0 cursor-pointer"
                    >
                      Mark read
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-12 text-center text-sm text-ink-muted">
            No programme update notifications yet.
          </p>
        )}
      </section>

      {/* Announcements */}
      <section className="lg:col-span-5 space-y-5">
        {canPost && (
          <form
            onSubmit={(e) => void handlePost(e)}
            className="bg-surface border border-line rounded-xl p-5 space-y-3"
          >
            <h2 className="font-serif text-lg font-semibold text-ink flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-gold-deep" aria-hidden="true" />
              <span>Post announcement</span>
            </h2>
            <p className="text-xs text-ink-muted">
              Scoped to <strong>{LEVEL_LABELS[defaultLevel]}</strong>.
            </p>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Announcement title"
              className="w-full px-3 py-2 text-sm bg-canvas/50 border border-line-strong rounded-lg focus:outline-none focus:bg-surface focus:border-navy"
              required
            />
            <textarea
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Share reminders, deadlines, or instructions..."
              className="w-full px-3 py-2 text-sm bg-canvas/50 border border-line-strong rounded-lg focus:outline-none focus:bg-surface focus:border-navy"
              required
            />
            <div className="flex items-center justify-between gap-3">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'normal' | 'important')}
                aria-label="Announcement priority"
                className="px-3 py-2 text-xs bg-surface border border-line-strong rounded-lg"
              >
                <option value="normal">Normal priority</option>
                <option value="important">Important notice</option>
              </select>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{submitting ? 'Posting...' : 'Post notice'}</span>
              </button>
            </div>
          </form>
        )}

        <div className="bg-surface border border-line rounded-xl p-5">
          <h3 className="font-serif text-lg font-semibold text-ink pb-3 border-b border-line">
            Active announcements
          </h3>
          {announcements.length > 0 ? (
            <ul className="divide-y divide-line">
              {announcements.map((ann) => {
                const canDelete =
                  profile.role === 'national_admin' || ann.createdByUid === profile.uid;
                return (
                  <li key={ann.id} className="py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold rounded ${levelBadgeClasses(ann.level)}`}
                        >
                          {LEVEL_LABELS[ann.level]}
                        </span>
                        {ann.priority === 'important' && (
                          <span className="text-[11px] font-semibold text-crimson">
                            Important
                          </span>
                        )}
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void onDeleteAnnouncement(ann.id)}
                          aria-label="Delete announcement"
                          className="p-1 text-ink-subtle hover:text-crimson cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="mt-1.5 text-sm font-semibold text-ink">
                      {ann.title}
                    </div>
                    <p className="mt-1 text-xs text-ink-muted leading-relaxed">
                      {ann.body}
                    </p>
                    <div className="mt-1.5 text-[11px] font-mono text-ink-subtle">
                      {ann.createdByName} · {formatTimestamp(ann.createdAt)}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-8 text-center text-xs text-ink-muted">
              No announcements posted.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
