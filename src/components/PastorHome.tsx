import { ProgrammeEvent } from '../types/programme';
import { PastorQuickBuilder } from './PastorQuickBuilder';

interface Props {
  year: number;
  events: ProgrammeEvent[];
  onMore: () => void;
  onSignOut: () => void;
}

export function PastorHome({ year, events, onMore, onSignOut }: Props) {
  return (
    <main className="mx-auto max-w-xl p-3">
      <PastorQuickBuilder year={year} events={events} />
      <div className="screen-only flex justify-between py-4 text-base underline">
        <button type="button" onClick={onMore}>Zvimwe / More options</button>
        <button type="button" onClick={onSignOut}>Buda / Sign out</button>
      </div>
    </main>
  );
}
