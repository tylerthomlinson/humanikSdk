/**
 * The list of humas in the panel, under their group headings, with a search once the list is long.
 * After the console's SidePanelHumaPicker, but the list is the app's own: only humas it defined.
 */

import { useState } from 'react';
import { HumaAvatar } from '../../faces/HumaAvatar.js';
import type { EmbeddedHuma } from '../types.js';
import { SearchBox } from './SearchBox.js';

const SEARCH_FROM = 7;

export interface HumaMark {
  working: boolean;
  replied: boolean;
}

export function HumaPicker({ humas, marks, onPick }: {
  humas: EmbeddedHuma[];
  marks: Record<string, HumaMark>;
  onPick: (id: string) => void;
}) {
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const shown = q ? humas.filter((h) => `${h.name} ${h.description ?? ''} ${h.group ?? ''}`.toLowerCase().includes(q)) : humas;
  const groups = [...new Set(shown.map((h) => h.group ?? ''))];

  return (
    <div className="hk-picker">
      {humas.length >= SEARCH_FROM && <SearchBox onChange={setSearch} placeholder="Search" />}
      <div className="hk-picker-list">
        {shown.length === 0 && <p className="hk-note">No huma matches “{search.trim()}”.</p>}
        {groups.map((group) => (
          <section key={group} aria-label={group || undefined}>
            {group && <h3 className="hk-picker-group">{group}</h3>}
            {shown.filter((h) => (h.group ?? '') === group).map((h) => {
              const mark = marks[h.id];
              return (
                <button key={h.id} type="button" className="hk-row" onClick={() => onPick(h.id)}>
                  <HumaAvatar seed={h.faceSeed ?? h.id} size={36} state={mark?.working ? 'working' : 'idle'} label={h.name} />
                  <span className="hk-row-text">
                    <span className="hk-row-name">{h.name}</span>
                    {(mark?.working || h.description) && <span className="hk-row-line">{mark?.working ? 'Working' : h.description}</span>}
                  </span>
                  {mark?.replied && <span className="hk-row-replied">Replied</span>}
                </button>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
