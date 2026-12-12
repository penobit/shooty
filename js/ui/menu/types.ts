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

/** A feature tile in the home layout's left column (CoD "GEAR UP / LOADOUTS" style cards). */
export interface MenuTile {
  id: string;
  title: string;
  subtitle?: string;
  /** Small corner flag, e.g. 'NEW', 'LAN'. */
  badge?: string;
  /** Optional icon / thumbnail node (SVG, weapon icon ...). */
  icon?: Node;
  key?: string;
  disabled?: boolean;
  onSelect: () => void;
}

/** The big call-to-action card (CoD yellow "PLAY · FIND A MATCH"). */
export interface MenuCta {
  id: string;
  label: string;
  sublabel?: string;
  key?: string;
  disabled?: boolean;
  elementId?: string;
  onSelect: () => void;
}

/**
 * Layout of a screen over the 3D stage:
 * - 'home'  : CoD home (ref images 1-2): operator centre, tiles left column, mode card + big CTA bottom-right.
 * - 'lobby' : CoD pre-game lobby (ref image 3): squad on stage, roster top-left, status top-centre,
 *             mode/map card bottom-left.
 * - 'panel' : a translucent full-width panel for dense content (loadout editor, settings, browser).
 */
export type MenuLayout = 'home' | 'lobby' | 'panel';

export type MenuTab = 'play' | 'multiplayer' | 'loadout' | 'settings';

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
  /** 3D backdrop. Default { kind: 'showcase' }. */
  stage?: MenuStageMode;
  /** home: left column tiles. */
  tiles?: MenuTile[];
  /** home: big call-to-action card bottom-right. */
  cta?: MenuCta;
  /** home: card above the CTA (e.g. "GAME MODES · SELECT GAME MODE"). */
  ctaInfo?: Node[];
  /** lobby: top-left roster panel ("3 / 8 WAITING IN LOBBY" + player rows). */
  topLeft?: Node[];
  /** lobby: top-centre status ("MATCH BEGINNING IN: 5"). */
  topCenter?: Node[];
  /** lobby: bottom-left mode/map card. */
  bottomLeft?: Node[];
}
