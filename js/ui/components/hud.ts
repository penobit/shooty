import '../armor-meter.ts';
import '../vitals-overlay.ts';

class GameHudElement extends HTMLElement {
  connectedCallback(): void {
    if (this.firstChild) return;
    this.innerHTML = `
      <div id="hud">
        <vitals-overlay></vitals-overlay>
        <div id="crosshair"><i class="ch-t"></i><i class="ch-b"></i><i class="ch-l"></i><i class="ch-r"></i></div>
        <div id="hitMarker"></div>
        <div id="dmgFlash"></div>
        <div id="stats">
          <armor-meter></armor-meter>
          <div id="grenadePill" aria-label="Grenade equipment">
            <div class="pill grenadeEquipment" aria-label="Primary grenade">
              <svg class="grenadeIcon" viewBox="0 0 64 96" aria-hidden="true"><path fill="#778a46" stroke="currentColor" stroke-width="2" d="M23 27 H41 L44 35 Q53 42 51 59 L48 78 Q46 89 32 89 Q18 89 16 78 L13 59 Q11 42 20 35 Z"/><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M20 49 H44 M17 64 H47 M25 37 L23 83 M39 37 L41 83 M23 27 V19 H41 V27 M40 20 L51 15 L54 18 L46 38 M24 19 Q15 10 11 18 Q9 25 17 27"/></svg>
              <span id="primaryGrenadeCount">0</span>
            </div>
            <div class="pill grenadeEquipment" aria-label="Secondary grenade" id="secondaryGrenadeEquipment" data-kind="flash">
              <svg class="grenadeIcon grenadeFlashIcon" viewBox="0 0 64 96" aria-hidden="true"><path fill="#9eaab3" stroke="currentColor" stroke-width="2" d="M20 26 H44 L47 33 V82 Q47 89 40 89 H24 Q17 89 17 82 V33 Z"/><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M20 44 H44 M20 69 H44 M26 34 V80 M38 34 V80 M23 24 V16 H41 V24 M40 17 L51 12 L54 15 L45 31 M24 16 Q15 7 11 15 Q9 22 17 24"/></svg>
              <svg class="grenadeIcon grenadeSmokeIcon" viewBox="0 0 64 96" aria-hidden="true"><path fill="#718680" stroke="currentColor" stroke-width="2" d="M19 30 H45 L48 37 V79 Q48 87 41 87 H23 Q16 87 16 79 V37 Z"/><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M19 48 H45 M19 60 H45 M23 29 V20 H41 V29 M39 21 L51 16 L53 19 L45 34 M24 20 Q15 11 11 19 Q9 26 17 28"/></svg>
              <span id="secondaryGrenadeCount">0</span>
            </div>
          </div>
          <div class="pill">⭐ <span id="score">0</span></div>
          <div class="pill">👾 <span id="enemyCount">0</span></div>
        </div>
        <div id="toast"></div>
        <game-ping-feed aria-live="polite"></game-ping-feed>
        <ol id="opponentRoster" aria-label="Living opponents" hidden></ol>
        <div id="weaponPickupPrompt" hidden></div>
        <div id="weaponName">PISTOL</div>
        <div id="ammoDisplay"><span id="ammo">12</span><span class="reserve">/ <span id="reserve">∞</span></span></div>
        <div id="jumpIndicator">SPACE jump · SHIFT sprint</div>
        <armor-progress></armor-progress>
        <game-minimap></game-minimap>
      </div>`;
  }
}

if (!customElements.get('game-hud')) customElements.define('game-hud', GameHudElement);
