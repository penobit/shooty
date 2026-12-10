class GameHudElement extends HTMLElement {
  connectedCallback(): void {
    if (this.firstChild) return;
    this.innerHTML = `
      <div id="hud">
        <div id="crosshair"><i class="ch-t"></i><i class="ch-b"></i><i class="ch-l"></i><i class="ch-r"></i></div>
        <div id="hitMarker"></div>
        <div id="dmgFlash"></div>
        <div id="stats">
          <div class="pill">❤ <span id="hp">100</span></div>
          <div class="pill">⭐ <span id="score">0</span></div>
          <div class="pill">👾 <span id="enemyCount">0</span></div>
          <div class="pill" id="armorPill">🛡 <span id="armor">2</span> [4]</div>
        </div>
        <div id="grenadePill" title="Throw: 5 HE grenade · 6 flashbang · 7 smoke">
          <span data-grenade="he">HE <b>1</b></span>
          <span data-grenade="flash">FB <b>2</b></span>
          <span data-grenade="smoke">SG <b>1</b></span>
          [5-7]
        </div>
        <div id="toast"></div>
        <game-ping-feed aria-live="polite"></game-ping-feed>
        <ol id="opponentRoster" aria-label="Living opponents" hidden></ol>
        <div id="buyHint" hidden></div>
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
