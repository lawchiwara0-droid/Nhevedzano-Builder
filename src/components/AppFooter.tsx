/**
 * Hardcoded application attribution footer.
 * Intentionally immutable in source code — not stored in Firestore,
 * not editable via administrator settings, and unaffected by data resets.
 */
export function AppFooter({ className = '' }: { className?: string }) {
  return (
    <footer
      className={`screen-only w-full border-t border-line bg-surface px-4 sm:px-6 lg:px-8 py-3.5 text-center sm:text-left ${className}`}
    >
      <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-1.5 text-xs text-ink-muted">
        <p className="font-medium text-ink">
          &copy; 2026 | By Lawson Chiwara
        </p>
        <p className="text-[11px] text-ink-subtle">
          RCI Congregational Annual Programme Planner
        </p>
      </div>
    </footer>
  );
}
