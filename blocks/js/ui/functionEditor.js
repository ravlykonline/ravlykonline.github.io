/**
 * Вікно функції: назва і список параметрів. Усе разом зберігається одним кроком,
 * а виклики функції змінює core/functions.js.
 */
import { DEFAULT_PARAMETER } from '../data/blocks.js';
import { make, makeButton, openDialog, placeAt } from './dialog.js';

function nameInput(value, label) {
    const input = make('input', 'value-input');
    input.type = 'text';
    input.value = value;
    input.maxLength = 20;
    input.autocomplete = 'off';
    input.autocapitalize = 'none';
    input.spellcheck = false;
    input.setAttribute('aria-label', label);
    input.setAttribute('aria-describedby', 'function-error');
    input.addEventListener('focus', () => input.select());
    return input;
}

/**
 * @param fn блок функції
 * @param check(draft) → { name, params } або { error, at } (checkFunction)
 * @param onSave отримує перевірені { name, params }
 */
export function openFunctionEditor({ anchor, fn, check, onSave }) {
    const name = nameInput(fn.name, 'Назва функції');
    name.classList.add('value-input-name');
    /** Рядки параметрів: [{ from, input, row }]; from — номер параметра до зміни. */
    let params = [];
    const list = make('div', '');
    const hint = make('p', 'value-hint', 'Параметр — це число, яке вказують під час виклику. Наприклад, розмір фігури.');
    const message = make('p', 'value-hint value-error');
    message.id = 'function-error';
    message.setAttribute('role', 'alert');

    const { dialog, content } = openDialog(anchor, 'Функція', () => {
        const result = check({ name: name.value, params: params.map(({ from, input }) => ({ from, name: input.value })) });
        message.textContent = result.error ?? '';
        const invalid = result.at === 'name' ? name : params[result.at]?.input;
        [name, ...params.map(({ input }) => input)].forEach((input) => {
            input.setAttribute('aria-invalid', String(input === invalid));
        });
        invalid?.focus();
        return result.error ? null : () => onSave(result);
    });

    function refresh() {
        params.forEach(({ input, remove }, index) => {
            input.setAttribute('aria-label', `Параметр ${index + 1}`);
            remove.setAttribute('aria-label', `Вилучити параметр ${index + 1}`);
        });
        hint.hidden = params.length > 0;
        if (dialog.open) placeAt(dialog, dialog.offsetLeft, dialog.offsetTop);
    }

    function addRow(value, from) {
        const param = { from, input: nameInput(value, ''), row: make('div', 'value-row') };
        param.remove = makeButton('', 'blk-pop-step value-remove', () => {
            const index = params.indexOf(param);
            params = params.filter((other) => other !== param);
            param.row.remove();
            message.textContent = '';
            refresh();
            (params[index] ?? params.at(-1))?.remove.focus();
            if (!params.length) add.focus();
        });
        const icon = make('span', 'ui-icon icon-times');
        icon.setAttribute('aria-hidden', 'true');
        param.remove.append(icon);
        param.row.append(param.input, param.remove);
        params.push(param);
        list.append(param.row);
        return param;
    }

    const add = makeButton('Додати параметр', 'value-option', () => {
        const taken = new Set(params.map(({ input }) => input.value.trim().toLowerCase()));
        let value = DEFAULT_PARAMETER;
        for (let number = 2; taken.has(value); number += 1) value = `${DEFAULT_PARAMETER}${number}`;
        const { input } = addRow(value, null);
        refresh();
        input.focus();
    });

    fn.params.forEach((param, index) => addRow(param, index));
    const label = make('span', 'value-label', 'Назва');
    const section = make('div', 'value-params');
    section.setAttribute('role', 'group');
    section.setAttribute('aria-label', 'Параметри');
    section.append(make('span', 'value-label', 'Параметри'), list, hint, add);
    content.append(label, name, section, message);
    refresh();

    const rect = anchor.getBoundingClientRect();
    // Фокус у полі назви одразу відкрив би клавіатуру на телефоні й закрив параметри.
    dialog.tabIndex = -1;
    dialog.autofocus = true;
    dialog.showModal();
    placeAt(dialog, rect.left, rect.bottom + 8);
    dialog.focus();
}
