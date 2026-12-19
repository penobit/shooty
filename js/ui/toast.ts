/** Temporary centered notification shared by menus and gameplay. */
export class ToastElement extends HTMLElement {
  private timer: ReturnType<typeof setTimeout> | undefined;

  connectedCallback(): void {
    this.setAttribute('role', 'status');
    this.setAttribute('aria-live', 'polite');
  }

  show(message: string): void {
    this.textContent = message;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.remove(), 4000);
  }

  disconnectedCallback(): void {
    clearTimeout(this.timer);
  }
}

if (!customElements.get('game-toast')) customElements.define('game-toast', ToastElement);

export function showToast(message: string): void {
  let toast = document.querySelector<ToastElement>('game-toast');
  if (!toast) {
    toast = document.createElement('game-toast') as ToastElement;
    document.body.append(toast);
  }
  toast.show(message);
}
