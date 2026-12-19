// CONTRACT (shared by every menu screen). Owned by the menu-shell agent.

/** One button in the bottom action bar. All menu options live in that bar. */
export interface MenuAction {
  id: string;
  label: string;
  /** Keyboard hint shown on the button and bound while the screen is open, e.g. 'ENTER', 'ESC', 'R'. */
  key?: string;
  primary?: boolean;
  disabled?: boolean;
  /** Optional DOM id for the rendered button (e.g. 'menuBtn', which game-flow.ts listens for). */
  elementId?: string;
  onSelect: () => void;
}

import type { MenuStageMode } from '../lobby/menu-stage.ts';

/**
 * Layout of a screen over the 3D stage:
 * - 'home'  : CoD home: the operator stands in the centre; `content` is a compact column on the
 *             left, `ctaInfo` and the primary action (big PLAY button) sit bottom-right.
 * - 'lobby' : CoD pre-game lobby: everyone on stage; `content` is the status block top-centre,
 *             `side` the roster on the right, `bottomLeft` an info card, `ctaInfo` and the
 *             primary action bottom-right.
 * - 'panel' : a translucent full-width panel for dense content (loadout editor, settings, browser).
 * In 'home' and 'lobby' the first primary action becomes the big button and the other actions
 * form a thin link bar along the bottom.
 */
export type MenuLayout = 'home' | 'lobby' | 'panel';

export type MenuTab = 'play' | 'multiplayer' | 'loadout' | 'character' | 'settings';

export interface MenuScreen {
  /** Highlighted top-nav tab; null hides the nav (pause, lobby, matchmaking). */
  tab: MenuTab | null;
  kicker?: string; // small label above the title
  title: string;
  subtitle?: string;
  /** Main stage (centre). */
  content: Node[];
  /** Optional right-hand column (match details, team list ...). */
  side?: Node[];
  /** Bottom action bar, left to right (thin link bar like ref image 3). */
  actions: MenuAction[];
  /** Default 'panel'. */
  layout?: MenuLayout;
  /** Place the primary action in the large bottom-right dock, including on panel screens. */
  dockPrimary?: boolean;
  /** 3D backdrop. Default { kind: 'showcase' }. */
  stage?: MenuStageMode;
  /** home / lobby: card above the big button (e.g. the selected mode and map). */
  ctaInfo?: Node[];
  /** lobby: card in the bottom-left corner (match details). */
  bottomLeft?: Node[];
}
