/**
 * GroupAvatar (0.6.0): the console's group picture. Humi first, at most three faces, never the app
 * or the signed-in user, and the face styles added to the page once.
 */

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GroupMemberView } from '../groupTypes.js';
import { GroupAvatar } from './GroupAvatar.js';

const faces: GroupMemberView[] = [
  { id: 'u_ana', kind: 'person', name: 'Ana Ruiz' },
  { id: null, kind: 'app', name: 'Sales portal' },
  { id: 'h_sales', kind: 'huma', name: 'Sales' },
  { id: 'u_ben', kind: 'person', name: 'Ben Ode' },
  { id: 'h_support', kind: 'huma', name: 'Support' },
];

describe('GroupAvatar', () => {
  it('draws up to three faces, humi first, leaving out the app and the signed-in user', () => {
    const { container, getByRole } = render(<GroupAvatar faces={faces} selfId="u_ana" size={40} />);
    const drawn = Array.from(container.querySelectorAll('svg[aria-label]')).map((s) => s.getAttribute('aria-label'));
    expect(drawn).toEqual(['Sales (huma)', 'Support (huma)', 'Ben Ode']);
    expect(getByRole('img', { name: 'Sales, Support, Ben Ode' })).toBeTruthy();
  });

  it('adds the face styles to the page once', () => {
    render(<><GroupAvatar faces={faces} /><GroupAvatar faces={faces} /></>);
    expect(document.querySelectorAll('style#humanik-face-styles')).toHaveLength(1);
  });

  it('draws a plain disc for a group with no one to show', () => {
    const { getByRole } = render(<GroupAvatar faces={[{ id: null, kind: 'app', name: 'Sales portal' }]} label="Roof leads" />);
    expect(getByRole('img', { name: 'Roof leads' }).textContent).toBe('RL');
  });
});
