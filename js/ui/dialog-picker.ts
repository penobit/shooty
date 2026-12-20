export interface DialogPickerOption<K extends string> {
  key: K;
  name: string;
  description: string;
}

export interface DialogPickerConfig<K extends string> {
  label: string;
  getSelected: () => K;
  options: DialogPickerOption<K>[];
  onSelect: (key: K) => void;
  disabled?: boolean;
}

class ChoicePickerElement<K extends string = string> extends HTMLElement {
  config!: DialogPickerConfig<K>;

  connectedCallback(): void {
    if (!this.config || this.firstChild) return;
    this.render();
  }

  private render(): void {
    const config = this.config;
    const button = document.createElement('button');
    button.type = 'button';
    button.disabled = config.disabled === true;
    button.className = 'dialogPickerCurrent';
    button.setAttribute('aria-haspopup', 'dialog');

    const dialog = document.createElement('dialog');
    dialog.className = 'choiceDialog';
    dialog.setAttribute('aria-label', config.label);
    const header = document.createElement('header');
    header.className = 'choiceDialogHeader';
    const kicker = document.createElement('span');
    kicker.className = 'choiceDialogKicker';
    kicker.textContent = 'MISSION CONFIGURATION';
    const heading = document.createElement('h2');
    heading.className = 'choiceDialogTitle';
    heading.textContent = config.label;
    header.append(kicker, heading);
    const options = document.createElement('div');
    options.className = 'choiceOptions';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'choiceDialogClose';
    close.textContent = 'BACK';
    close.addEventListener('click', () => dialog.close());

    const optionButtons = new Map<K, HTMLButtonElement>();
    for (const [index, item] of config.options.entries()) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'choiceOption';
      const number = document.createElement('span');
      number.className = 'choiceOptionNumber';
      number.setAttribute('aria-hidden', 'true');
      number.textContent = String(index + 1).padStart(2, '0');
      const name = document.createElement('span');
      name.className = 'choiceName';
      name.textContent = item.name;
      const description = document.createElement('span');
      description.className = 'choiceDescription';
      description.textContent = item.description;
      const details = document.createElement('span');
      details.className = 'choiceOptionDetails';
      details.append(name, description);
      option.append(number, details);
      option.addEventListener('click', () => {
        config.onSelect(item.key);
        renderSelection();
        dialog.close();
      });
      optionButtons.set(item.key, option);
      options.append(option);
    }
    const footer = document.createElement('footer');
    footer.className = 'choiceDialogFooter';
    footer.append(close);
    dialog.append(header, options, footer);
    button.addEventListener('click', () => {
      renderSelection();
      dialog.showModal();
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    this.className = 'dialogPicker';
    this.append(button, dialog);

    function renderSelection(): void {
      const selected = config.getSelected();
      const item = config.options.find((option) => option.key === selected) ?? config.options[0];
      if (!item) return;
      button.replaceChildren();
      const label = document.createElement('span');
      label.className = 'choiceCurrentLabel';
      label.textContent = config.label;
      const name = document.createElement('span');
      name.className = 'choiceName';
      name.textContent = item.name;
      const description = document.createElement('span');
      description.className = 'choiceDescription';
      description.textContent = item.description;
      const prompt = document.createElement('span');
      prompt.className = 'choicePrompt';
      prompt.textContent = 'CHANGE  ↗';
      button.append(label, name, description, prompt);
      button.setAttribute('aria-label', `Current selection: ${item.name}. ${config.label}`);
      for (const [key, option] of optionButtons) {
        option.classList.toggle('selected', key === selected);
        if (key === selected) option.setAttribute('aria-current', 'true');
        else option.removeAttribute('aria-current');
      }
    }

    renderSelection();
  }
}

if (!customElements.get('choice-picker'))
  customElements.define('choice-picker', ChoicePickerElement);

/** Create the reusable choice-picker web component with its application-specific options. */
export function buildDialogPicker<K extends string>(config: DialogPickerConfig<K>): HTMLElement {
  const picker = document.createElement('choice-picker') as ChoicePickerElement<K>;
  picker.config = config;
  return picker;
}
