const FEED_MS = 5000;
const FEED_MAX = 5;

export class GamePingFeedElement extends HTMLElement {
  show(target: string): void {
    const line = document.createElement('div');
    line.className = 'mpFeedLine';
    line.textContent = `You marked ${target}`;
    this.appendChild(line);
    while (this.childElementCount > FEED_MAX) this.firstElementChild?.remove();
    window.setTimeout(() => line.classList.add('fade'), FEED_MS - 600);
    window.setTimeout(() => line.remove(), FEED_MS);
  }

  clear(): void {
    this.replaceChildren();
  }
}

if (!customElements.get('game-ping-feed'))
  customElements.define('game-ping-feed', GamePingFeedElement);

export function getSoloPingFeed(): GamePingFeedElement | null {
  return document.querySelector<GamePingFeedElement>('game-ping-feed');
}
