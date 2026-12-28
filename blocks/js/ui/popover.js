/**
 * Один спливаючий елемент для полів блоків: кнопки −/+ і швидкий вибір,
 * список кольорів. Адаптовано з artist/js/ui/popover.js.
 */
let popover = null;
let outsideHandler = null;
let currentAnchor = null;
let stopWatchingScroll = null;

// Клавіатура телефона закриває низ екрана вже після відкриття.
window.visualViewport.addEventListener('resize', () => {
    if (popover && !popover.hidden) place(currentAnchor);
});

export function closePopover() {
    if (!popover || popover.hidden) return;
    popover.hidden = true;
    popover.replaceChildren();
    popover.onkeydown = null;
    stopWatchingScroll?.();
    stopWatchingScroll = null;
    document.removeEventListener('pointerdown', outsideHandler, true);
}

function open(anchor, role, label) {
    closePopover();
    if (!popover) {
        popover = document.createElement('div');
        popover.className = 'blk-popover';
        document.body.appendChild(popover);
    }
    popover.hidden = false;
    popover.setAttribute('role', role);
    popover.setAttribute('aria-label', label);
    outsideHandler = (event) => {
        if (!popover.contains(event.target) && !anchor.contains(event.target)) closePopover();
    };
    document.addEventListener('pointerdown', outsideHandler, true);
    // Подія scroll від прокрутки до поля може надійти вже після відкриття меню.
    const canvas = anchor.closest('.ws-canvas');
    if (canvas) {
        const { scrollTop, scrollLeft } = canvas;
        const onScroll = () => {
            if (canvas.scrollTop !== scrollTop || canvas.scrollLeft !== scrollLeft) closePopover();
        };
        canvas.addEventListener('scroll', onScroll, { passive: true });
        stopWatchingScroll = () => canvas.removeEventListener('scroll', onScroll);
    }
    return popover;
}

function place(anchor) {
    currentAnchor = anchor;
    const rect = anchor.getBoundingClientRect();
    const margin = 6;
    popover.style.left = '0px';
    popover.style.top = '0px';
    const width = popover.offsetWidth;
    const height = popover.offsetHeight;
    let top = rect.bottom + margin;
    const { offsetTop, height: visibleHeight } = window.visualViewport;
    if (top + height > offsetTop + visibleHeight - margin) top = Math.max(offsetTop + margin, rect.top - height - margin);
    popover.style.left = `${Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin))}px`;
    popover.style.top = `${top}px`;
}

function makeButton(text, className, label, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = text;
    if (label) button.setAttribute('aria-label', label);
    // Не забираємо фокус із поля, поки натискають кнопки.
    button.addEventListener('pointerdown', (event) => event.preventDefault());
    button.addEventListener('click', onClick);
    return button;
}

function row(className) {
    const element = document.createElement('div');
    element.className = className;
    popover.appendChild(element);
    return element;
}

/** steps, quick, kinds: [{ text, label, run }] — рядки кнопок під числовим полем. */
export function openNumberPopover({ anchor, label, steps, quick = [], kinds = [] }) {
    open(anchor, 'group', `${label}: змінити`);
    row('blk-popover-row').append(...steps.map((item) => makeButton(item.text, 'blk-pop-step', item.label, item.run)));
    if (quick.length) {
        row('blk-popover-row blk-popover-quick')
            .append(...quick.map((item) => makeButton(item.text, 'blk-pop-quick', item.label, item.run)));
    }
    if (kinds.length) {
        row('blk-popover-row blk-popover-kinds')
            .append(...kinds.map((item) => makeButton(item.text, 'blk-pop-kind', item.label, item.run)));
    }
    place(anchor);
}

/** items: [{ label, dot?, selected?, onSelect }]; isMenu — список дій, а не вибір значення. */
export function openListPopover({ anchor, label, items, isMenu = false }) {
    open(anchor, isMenu ? 'menu' : 'listbox', label);
    const buttons = items.map((item) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'blk-pop-item';
        button.tabIndex = -1;
        button.setAttribute('role', isMenu ? 'menuitem' : 'option');
        if (!isMenu) button.setAttribute('aria-selected', String(item.selected));
        if (item.dot) {
            const dot = document.createElement('span');
            dot.className = 'blk-color-dot';
            dot.setAttribute('aria-hidden', 'true');
            dot.style.background = item.dot;
            button.appendChild(dot);
        }
        button.append(item.label);
        button.addEventListener('click', () => {
            closePopover();
            item.onSelect();
        });
        popover.appendChild(button);
        return button;
    });
    popover.onkeydown = (event) => {
        const current = buttons.indexOf(document.activeElement);
        const focusAt = (index) => buttons[(index + buttons.length) % buttons.length].focus();
        if (event.key === 'ArrowDown') focusAt(current + 1);
        else if (event.key === 'ArrowUp') focusAt(current - 1);
        else if (event.key === 'Home') focusAt(0);
        else if (event.key === 'End') focusAt(buttons.length - 1);
        else if (event.key === 'Escape' || event.key === 'Tab') {
            closePopover();
            anchor.focus();
            if (event.key === 'Tab') return;
        } else return;
        event.preventDefault();
    };
    place(anchor);
    (buttons[items.findIndex((item) => item.selected)] ?? buttons[0]).focus();
}
