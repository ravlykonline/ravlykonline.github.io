/**
 * Спільна рамка вікон редактора: «Готово» застосовує зміни одним кроком,
 * Esc і «Скасувати» нічого не змінюють.
 */
export function make(tag, className, text = '') {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
}

export function makeButton(text, className, onClick, { label = '', pressed = null, disabled = false } = {}) {
    const button = make('button', className, text);
    button.type = 'button';
    button.disabled = disabled;
    if (label) button.setAttribute('aria-label', label);
    if (pressed !== null) button.setAttribute('aria-pressed', String(pressed));
    button.addEventListener('click', onClick);
    return button;
}

/**
 * Ставить вікно в точку (left, top), але так, щоб воно цілком було на екрані.
 * visualViewport — частина екрана, не закрита клавіатурою телефона.
 */
export function placeAt(dialog, left, top) {
    const margin = 8;
    const { offsetTop, height } = window.visualViewport;
    const maxTop = offsetTop + height - dialog.offsetHeight - margin;
    const maxLeft = window.innerWidth - dialog.offsetWidth - margin;
    dialog.style.top = `${Math.max(offsetTop + margin, Math.min(top, maxTop))}px`;
    dialog.style.left = `${Math.max(margin, Math.min(left, maxLeft))}px`;
}

/**
 * @param save() викликають «Готово», Enter у полі та дотик повз вікно. Повертає
 *   дію, яку треба виконати після закриття, або null, щоб лишити вікно відкритим
 * @param anchor поле, до блока якого повертається фокус
 * @returns {{ dialog: HTMLDialogElement, content: HTMLElement }}
 */
export function openDialog(anchor, label, save) {
    const dialog = make('dialog', 'value-dialog');
    dialog.setAttribute('aria-label', label);
    const content = make('div', 'value-content');
    const actions = make('div', 'value-actions');
    const finish = () => {
        const apply = save();
        if (!apply) return;
        dialog.close(); // поки вікно відкрите, фокус на блок не перейде
        apply();
    };
    actions.append(
        makeButton('Скасувати', 'btn', () => dialog.close()),
        makeButton('Готово', 'btn btn-done', finish),
    );
    dialog.append(make('p', 'value-title', label), content, actions);
    dialog.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.target.tagName !== 'INPUT') return;
        event.preventDefault();
        finish();
    });
    // Відступи й смуга прокручування — теж вікно, тому дивимося на координати.
    const isOutside = (event) => {
        const rect = dialog.getBoundingClientRect();
        return event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right
            || event.clientY < rect.top || event.clientY > rect.bottom);
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => { pressedOutside = isOutside(event); });
    dialog.addEventListener('click', (event) => {
        if (pressedOutside && isOutside(event)) finish();
    });
    const keepOnScreen = () => placeAt(dialog, dialog.offsetLeft, dialog.offsetTop);
    window.visualViewport.addEventListener('resize', keepOnScreen);
    dialog.addEventListener('close', () => {
        window.visualViewport.removeEventListener('resize', keepOnScreen);
        dialog.remove();
        if (document.activeElement === document.body) anchor.closest('.blk')?.focus();
    });
    document.body.appendChild(dialog);
    return { dialog, content };
}
