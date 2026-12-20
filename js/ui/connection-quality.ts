/** Match connection metrics; packet loss is omitted when not measured or zero. */
export class ConnectionQualityElement extends HTMLElement {
  connectedCallback(): void {
    this.style.cssText =
      'position:absolute;top:12px;right:12px;z-index:12;pointer-events:none;color:white;background:rgba(10,15,25,.75);padding:6px 10px;border-radius:6px;font:bold 12px system-ui,sans-serif;text-shadow:0 1px 3px black';
  }

  setMetrics(latencyMs: number | null, packetLoss: number | null = null): void {
    const latency = document.createElement('span');
    latency.textContent = latencyMs === null ? '—' : String(latencyMs);
    if (latencyMs !== null && latencyMs > 100) latency.style.color = '#ff4b4b';
    else if (latencyMs !== null && latencyMs > 80) latency.style.color = '#ffd36b';
    this.replaceChildren('PING ', latency, latencyMs === null ? '' : ' ms');
    if (packetLoss !== null && Number.isFinite(packetLoss) && packetLoss > 0) {
      this.append(` · PACKET LOSS ${Math.min(100, packetLoss)}%`);
    }
    this.title =
      packetLoss === null
        ? 'Round-trip time to the game server. Packet loss is unavailable over WebSocket.'
        : 'Round-trip time to the game server and measured packet loss.';
  }
}

if (!customElements.get('connection-quality'))
  customElements.define('connection-quality', ConnectionQualityElement);
