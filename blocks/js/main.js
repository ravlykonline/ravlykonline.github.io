/**
 * «РАВЛИК Блоки»: стан програми, палітра, редагування й запуск.
 * Програма живе в пам'яті сторінки (без localStorage); зберегти її можна лише у файл.
 */
import { MAX_RECURSION_DEPTH } from '../../js/modules/constants.js';
import { buildShareLink, copyTextToClipboard } from '../../js/modules/share.js';
import { BLOCK_CATEGORIES, BLOCK_TYPES, blockDefinitions } from './data/blocks.js';
import { createBlock } from './core/blockTree.js';
import { buildProgramCode } from './core/codegen.js';
import {
    checkFunction, chooseFunction, functionNamed, listFunctions, prepareNewBlock, updateFunction,
} from './core/functions.js';
import { clearHistory, canRedo, canUndo, pushSnapshot, redo, undo } from './core/history.js';
import * as tree from './core/program.js';
import { FILE_ERRORS, MAX_FILE_BYTES, programLimitError, readProgram, serializeProgram } from './core/programFile.js';
import { hasEmptyCondition } from './core/values.js';
import {
    eachBlock, guaranteedVariablesAbove, renameVariable, variableRenameError, variablesAbove, variableTargets,
} from './core/variables.js';
import { buildBlock, buildHat, describeBlock, syncShapes } from './ui/blockView.js';
import { createDragController } from './ui/dragdrop.js';
import { downloadText, programFileName, readText } from './ui/files.js';
import { closePopover, openListPopover } from './ui/popover.js';
import { insertValue, paletteValues, slotAt, valueLabel, valueSample } from './ui/valueEditor.js';
import { createStage } from './ui/stage.js';

/** Головний редактор не відкриває довші посилання. */
const MAX_SHARE_URL_LENGTH = 7000;

const byId = (id) => document.getElementById(id);
const dom = {
    editor: byId('editor'),
    palette: byId('palette'),
    paletteNav: byId('palette-nav'),
    paletteList: byId('palette-list'),
    canvas: byId('workspace'),
    code: byId('code-view'),
    status: byId('status'),
    run: byId('run-btn'),
    runLabel: byId('run-label'),
    step: byId('step-btn'),
    stop: byId('stop-btn'),
    undo: byId('undo-btn'),
    redo: byId('redo-btn'),
    clear: byId('clear-btn'),
    files: byId('files-btn'),
    openInput: byId('open-input'),
    tabBlocks: byId('tab-blocks'),
    tabCode: byId('tab-code'),
    tabStage: byId('tab-stage'),
    copy: byId('copy-btn'),
    open: byId('open-link'),
};

/** На телефоні в шапці немає місця, тож ті самі посилання стоять під програмою. */
const programNav = byId('site-nav').cloneNode(true);
programNav.removeAttribute('id');

/** Телефон: полотно — окрема вкладка (той самий запит, що й у css/page.css). */
const compact = window.matchMedia('(max-width: 40rem), (max-width: 62rem) and (max-height: 30rem)');

let program = [];
let nextId = 1;
/** Програма, яка вже лежить у файлі (текст файлу). */
let savedText = '';
/** Вкладений список { parentId, listKey }, куди палітра додає блоки; null — кінець програми. */
let target = null;
let running = false;
/** Програма йде по одній команді («Крок»). */
let stepping = false;
let dragSnapshot = null;
let dragTail = [];
let dragController = null;

const stage = createStage({
    watch: byId('step-watch'),
    box: byId('canvas-box'),
    canvas: byId('ravlyk-canvas'),
    backgroundCanvas: byId('ravlyk-background-canvas'),
    onNotice: (message) => setStatus(message),
});

function setStatus(message, isError = false) {
    dom.status.textContent = message;
    dom.status.classList.toggle('is-error', isError);
}

const blockElement = (id) => dom.canvas.querySelector(`[data-block-id="${id}"]`);

function withinLimits() {
    const error = programLimitError(program);
    if (error) setStatus(`Зміну не застосовано. ${error}`, true);
    return !error;
}

// Перевіряємо до запису в історію, щоб відхилена зміна не стирала «Повторити».
function finishEdit(before) {
    // Блок повернули на місце: порожній крок скасування стер би й «Повторити».
    if (JSON.stringify(program) === JSON.stringify(before)) {
        render();
        return true;
    }
    const accepted = withinLimits();
    if (accepted) pushSnapshot(before);
    else program = before;
    render();
    return accepted;
}

function commit(change) {
    if (running) return false;
    const before = JSON.parse(JSON.stringify(program));
    if (change() === false) return false;
    return finishEdit(before);
}

/** Новий блок у точці slot; null — вставити не вдалося. */
function insertNew(type, slot) {
    const block = createBlock(type, nextId);
    const added = commit(() => {
        if (!tree.insertAt(program, [block], slot)) return false;
        if (type === 'change' && !variablesAbove(program, block.id).length) {
            tree.removeBlock(program, block.id);
            setStatus('Спершу додай вище блок «створити» з групи «Змінні».', true);
            return false;
        }
        prepareNewBlock(program, block);
        return true;
    });
    if (!added) return null;
    nextId += 1;
    return block;
}

function addBlock(type) {
    // Функція доступна в усій програмі, тож дотик не ховає її у вибраний цикл; перетягнути можна будь-куди.
    const block = insertNew(type, type === 'function' ? {} : target ?? {});
    if (!block) return;
    revealInside(dom.canvas, blockElement(block.id));
    const isOrphan = type === 'call' && !functionNamed(program, block.name);
    setStatus(`Додано блок «${describeBlock(block)}».${isOrphan ? ' Самої функції ще немає: додай і блок «функція».' : ''}`);
}

function changeField(id, key, value, { refocus = false, fieldId = key, path } = {}) {
    if (running) return;
    const { block } = tree.locate(program, id);
    if (JSON.stringify(block[key]) === JSON.stringify(value)) return;
    if (refocus) {
        commit(() => {
            const field = blockDefinitions[block.type].fields[key];
            if (field.declares) renameVariable(program, block, value);
            else if (field.kind === 'function') chooseFunction(program, block, value);
            else block[key] = value;
        });
        focusField(id, fieldId, path);
    } else {
        // Число вже показане в полі: перемальовування забрало б фокус.
        const previous = block[key];
        block[key] = value;
        const accepted = withinLimits();
        block[key] = previous;
        if (!accepted) return;
        pushSnapshot(program);
        block[key] = value;
        blockElement(id)?.setAttribute('aria-label', describeBlock(block));
        updateOutput();
    }
}

function focusField(id, fieldId, path) {
    const el = blockElement(id);
    const field = el.querySelector(`[data-field="${fieldId}"]`);
    // Фокус у полі введення знову відкрив би клавіатуру на телефоні.
    const slot = path ? field.querySelector(`[data-path="${path}"]`) : field;
    const control = slot?.matches('button') ? slot : slot?.querySelector(':scope > .expr-choice') ?? el;
    // Після перетягування палець уже вказує на видиме гніздо.
    control.focus({ preventScroll: dragController.shouldSuppressClick() });
}

/** Нові назва й параметри функції разом з усіма її викликами — один крок скасування. */
function changeFunction(id, next) {
    const { block } = tree.locate(program, id);
    const isSame = next.name === block.name && next.params.length === block.params.length
        && next.params.every((param, index) => param.from === index && param.name === block.params[index]);
    if (!isSame) commit(() => updateFunction(program, block, next));
    focusField(id, 'name');
}

const fieldContext = {
    onChange: changeField,
    onFunctionChange: changeFunction,
    checkFunction: (id, draft) => checkFunction(program, tree.locate(program, id).block, draft),
    notice: setStatus,
    renameError: (block, to) => variableRenameError(program, block, to),
    knownFor: (id) => guaranteedVariablesAbove(program, id),
    variablesFor: (id) => variablesAbove(program, id),
    functionNames: () => listFunctions(program).map((fn) => fn.name),
    paramsOf: (name) => functionNamed(program, name)?.params ?? [],
    canEdit: () => !running,
};

function fillList(listEl, blocks, emptyText) {
    listEl.dataset.owner = 'main';
    if (blocks.length === 0) {
        const slot = document.createElement('div');
        slot.className = 'blk-slot';
        slot.textContent = emptyText;
        listEl.appendChild(slot);
        return;
    }
    for (const block of blocks) {
        const el = buildBlock(block, {
            context: fieldContext,
            renderChildren: (mouth, parent, listKey) => {
                const isTarget = target?.parentId === parent.id && target.listKey === listKey;
                mouth.classList.toggle('is-target', isTarget);
                fillList(mouth, parent[listKey], isTarget ? 'Нові блоки додаються сюди' : 'Перетягни блок сюди');
            },
        });
        el.dataset.blockId = String(block.id);
        el.tabIndex = 0;
        el.setAttribute('role', 'group');
        el.setAttribute('aria-roledescription', 'блок');
        el.setAttribute('aria-label', describeBlock(block));
        listEl.appendChild(el);
    }
}

function render() {
    clearSelection();
    refreshVariables();
    closePopover();
    if (target && !tree.locate(program, target.parentId)) target = null;
    const { scrollLeft, scrollTop } = dom.canvas;
    const list = document.createElement('div');
    list.className = 'blk-list';
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Програма');
    fillList(list, program, 'Натисни блок у палітрі або перетягни його сюди');
    dom.canvas.replaceChildren(buildHat(), list, programNav);
    syncShapes(dom.canvas);
    dom.canvas.scrollTo(scrollLeft, scrollTop);
    updateOutput();
}

/** Код, посилання на редактор і доступність кнопок. */
function incompleteBlock() {
    for (const block of eachBlock(program)) {
        if (hasEmptyCondition(block.condition) || (block.type === 'change' && !block.name)) return block;
    }
    return null;
}

function updateOutput() {
    if (!running) stage.clearWatch();
    const incomplete = incompleteBlock();
    const { code } = buildProgramCode(program);
    dom.code.replaceChildren(...code.split('\n').map((line) => {
        const row = document.createElement('span');
        row.className = 'code-line';
        row.textContent = line;
        return row;
    }));
    const link = buildShareLink(code, `${window.location.origin}/`);
    dom.open.hidden = !code || Boolean(incomplete) || link.length > MAX_SHARE_URL_LENGTH;
    dom.open.href = link;
    dom.copy.disabled = !code || Boolean(incomplete);
    syncControls();
}

function syncControls() {
    dom.run.disabled = running && !stepping;
    dom.runLabel.textContent = stepping ? 'До кінця' : 'Старт';
    dom.step.disabled = running && !stepping;
    dom.stop.disabled = !running;
    dom.undo.disabled = running || !canUndo();
    dom.redo.disabled = running || !canRedo();
    dom.clear.disabled = running || program.length === 0;
    dom.files.disabled = running;
}

/** Підкреслює групу, яку зараз видно в стрічці палітри (телефон). */
function markCurrentGroup() {
    const list = dom.paletteList;
    const groups = [...list.children];
    const atEnd = list.scrollLeft > 0 && list.scrollLeft + list.clientWidth >= list.scrollWidth - 2;
    const left = list.scrollLeft + list.offsetLeft + 24;
    const current = atEnd ? groups.length - 1 : Math.max(0, groups.findLastIndex((group) => group.offsetLeft <= left));
    [...dom.paletteNav.children].forEach((chip, index) => {
        if (index === current) chip.setAttribute('aria-current', 'true');
        else chip.removeAttribute('aria-current');
    });
}

/** Прокручує лише контейнер: на телефоні сторінка має лишатися на полотні. */
function revealInside(container, el) {
    const outer = container.getBoundingClientRect();
    const inner = el.getBoundingClientRect();
    if (inner.top < outer.top) container.scrollTop -= outer.top - inner.top;
    else if (inner.bottom > outer.bottom) container.scrollTop += inner.bottom - outer.bottom;
}

/** Позначає блок і його рядок коду. Повідомлення має власний клас is-error, його не чіпаємо. */
function mark(className, id, line) {
    for (const root of [dom.canvas, dom.code]) {
        root.querySelectorAll(`.${className}`).forEach((node) => node.classList.remove(className));
    }
    if (id === undefined) return;
    const el = blockElement(id);
    el?.classList.add(className);
    if (el) revealInside(dom.canvas, el.querySelector('.blk-head'));
    const row = dom.code.children[line - 1];
    row?.classList.add(className);
    if (row) revealInside(dom.code, row);
}

/** «Старт», а під час кроків — решта програми без зупинок. */
function start() {
    if (!running) {
        run();
    } else if (stage.finish()) {
        stepping = false;
        syncControls();
        dom.stop.focus({ preventScroll: true });
        setStatus('Равлик малює…');
    }
}

function step() {
    if (running) stage.step();
    else run({ byStep: true });
}

async function run({ byStep = false } = {}) {
    const { code, blockIdByLine, lineByBlockId } = buildProgramCode(program);
    if (!code) {
        setStatus('Спочатку додай хоча б один блок.');
        return;
    }
    clearSelection();
    const incomplete = incompleteBlock();
    if (incomplete) {
        showView('blocks');
        mark('is-error', incomplete.id, lineByBlockId.get(incomplete.id));
        const missingName = incomplete.type === 'change';
        setStatus(missingName ? 'Вибери змінну, яку хочеш змінити.' : 'Додай умову в порожнє гніздо.', true);
        blockElement(incomplete.id).querySelector(missingName ? '[data-field="name"]' : '.expr-empty button')?.focus();
        return;
    }
    if (!byStep) document.activeElement?.blur?.();
    if (compact.matches) showView('stage');
    stage.resize();
    mark('is-error');
    running = true;
    stepping = byStep;
    let current = '';
    let lastLine;
    dom.canvas.classList.add('is-running');
    updateOutput();
    setStatus('Равлик малює…');
    try {
        await stage.run(code, (line) => {
            lastLine = line;
            const id = blockIdByLine.get(line);
            mark('is-active', id, line);
            if (!stepping) return;
            // На телефоні блоків під час малювання не видно, тож команду називає повідомлення.
            const found = tree.locate(program, id);
            current = found ? `«${describeBlock(found.block)}»` : 'команду';
            setStatus(`Виконується ${current}`);
        }, byStep ? () => setStatus(`Виконано ${current}. Далі — «Крок».`) : undefined);
        setStatus('Готово!');
    } catch (error) {
        if (error.messageKey === 'EXECUTION_STOPPED_BY_USER') {
            setStatus(error.message);
        } else {
            const friendly = error.name === 'RavlykError';
            const failed = tree.locate(program, blockIdByLine.get(error.line))?.block;
            const isEndless = ['COMMAND_QUEUE_OVERFLOW', 'EXECUTION_TIMEOUT'].includes(error.messageKey);
            const loop = isEndless ? tree.whileAround(program, blockIdByLine.get(error.line ?? lastLine)) : null;
            const line = loop ? lineByBlockId.get(loop.id) : error.line;
            let message = friendly ? error.message : 'Щось пішло не так. Спробуй ще раз.';
            if (error.messageKey === 'UNKNOWN_COMMAND' && failed?.type === 'call') {
                message = `Функції «${failed.name}» у програмі немає. Вибери в цьому блоці іншу або створи функцію з такою назвою.`;
            } else if (error.messageKey === 'TOO_MANY_NESTED_REPEATS') {
                message = `Функції викликають одна одну без зупинки: глибше ніж ${MAX_RECURSION_DEPTH} викликів не можна. `
                    + 'Якщо функція викликає саму себе, постав цей виклик в «якщо» і щоразу змінюй значення.';
            } else if (loop) {
                message = `Цикл «${describeBlock(loop)}» повторюється надто довго. `
                    + 'Перевір, чи змінюється всередині те, що стоїть в умові, або додай «стоп».';
                // Ліміт спрацьовує в довільному місці, тож винним може бути й зовнішній цикл.
                if (tree.whileAround(program, tree.locate(program, loop.id).parentId)) {
                    message += ' Перевір і цикл «поки» навколо нього.';
                }
            }
            setStatus(message, true);
            if (compact.matches) showView('blocks');
            mark('is-error', blockIdByLine.get(line), line);
        }
    } finally {
        running = false;
        stepping = false;
        dom.canvas.classList.remove('is-running');
        document.querySelectorAll('.is-active').forEach((node) => node.classList.remove('is-active'));
        const { run: runButton, stop } = dom;
        const focusLost = document.activeElement === stop || document.activeElement === document.body;
        syncControls();
        if (focusLost) runButton.focus({ preventScroll: true });
    }
}

function restore(step) {
    if (running) return;
    const previous = step(program);
    if (!previous) return;
    program = previous;
    nextId = Math.max(nextId, tree.maxId(program) + 1);
    render();
}

// Дотик до елемента палітри, потім до гнізда — альтернатива перетягуванню.
let selected = null;

function clearSelection() {
    if (!selected) return;
    selected.button.setAttribute('aria-pressed', 'false');
    dom.canvas.querySelectorAll('.can-insert').forEach((el) => el.classList.remove('can-insert'));
    selected = null;
}

/** Однакові правила вибору гнізд для дотику й перетягування. */
function compatibleSockets(spec) {
    const available = spec.kind === 'var' ? variableTargets(program, spec.name) : null;
    return [...dom.canvas.querySelectorAll('[data-socket]')].filter((el) => {
        if (available) return el.dataset.socket === 'number' && available.has(Number(el.closest('.blk').dataset.blockId));
        return slotAt(el, spec);
    });
}

function expressionButton(spec) {
    const button = valueSample(spec);
    button.classList.add('blk-palette');
    button.dataset.expression = JSON.stringify(spec);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
        if (running || dragController.shouldSuppressClick()) return;
        const cancel = selected?.button === button;
        clearSelection();
        if (cancel) {
            setStatus('Вибір скасовано.');
            return;
        }
        const slots = compatibleSockets(spec);
        if (!slots.length) {
            setStatus('Немає відповідного поля. Спершу додай команду з таким полем.');
            return;
        }
        selected = { button, spec };
        button.setAttribute('aria-pressed', 'true');
        slots.forEach((el) => el.classList.add('can-insert'));
        setStatus(`Вибери підсвічене поле для «${valueLabel(spec)}».`);
    });
    return button;
}

function refreshVariables() {
    const names = new Set();
    for (const block of eachBlock(program)) {
        if (block.type === 'create' || block.type === 'assign') names.add(block.name);
        if (block.type === 'function') block.params.forEach((name) => names.add(name));
    }
    const group = dom.paletteList.querySelector('.cat-data');
    group.querySelectorAll('[data-expression]').forEach((button) => button.remove());
    for (const name of names) group.append(expressionButton({ kind: 'var', name }));
}

dom.canvas.addEventListener('click', (event) => {
    if (!selected) return;
    const { spec } = selected;
    const slot = slotAt(event.target, spec);
    clearSelection();
    if (!slot) {
        setStatus('Вибір скасовано.');
        return;
    }
    event.stopPropagation();
    closePopover();
    setStatus(`Вставлено «${valueLabel(spec)}».`);
    insertValue(slot, spec);
}, true);

document.addEventListener('keydown', (event) => {
    if (!selected) return;
    if (event.key === 'Enter' && event.target.matches('input.can-insert')) {
        event.preventDefault();
        event.stopPropagation();
        event.target.click();
        return;
    }
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    clearSelection();
    setStatus('Вибір скасовано.');
}, true);

function buildPalette() {
    for (const category of BLOCK_CATEGORIES) {
        const group = document.createElement('div');
        group.className = `pal-group cat-${category.id}`;
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', category.title);
        const heading = document.createElement('h3');
        heading.className = 'pal-heading';
        const dot = document.createElement('span');
        dot.className = 'pal-heading-dot';
        dot.setAttribute('aria-hidden', 'true');
        heading.append(dot, category.title);
        group.appendChild(heading);
        for (const type of BLOCK_TYPES.filter((name) => blockDefinitions[name].category === category.id)) {
            const sample = createBlock(type, 0);
            const button = buildBlock(sample, { tag: 'button' });
            button.type = 'button';
            button.classList.add('blk-palette');
            button.dataset.paletteType = type;
            button.setAttribute('aria-label', `Додати блок: ${describeBlock(sample)}`);
            button.addEventListener('click', () => {
                if (!dragController.shouldSuppressClick()) addBlock(type);
            });
            group.appendChild(button);
        }
        for (const spec of paletteValues[category.id] ?? []) group.append(expressionButton(spec));
        dom.paletteList.appendChild(group);

        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `pal-chip cat-${category.id}`;
        const chipDot = document.createElement('span');
        chipDot.className = 'pal-heading-dot';
        chipDot.setAttribute('aria-hidden', 'true');
        chip.append(chipDot, category.short ?? category.title);
        chip.addEventListener('click', () => {
            dom.paletteList.scrollLeft = group.offsetLeft - dom.paletteList.offsetLeft;
        });
        dom.paletteNav.appendChild(chip);
    }
    dom.paletteList.addEventListener('scroll', markCurrentGroup, { passive: true });
    new ResizeObserver(markCurrentGroup).observe(dom.paletteList);
    markCurrentGroup();
    syncShapes(dom.paletteList);
}

dragController = createDragController({
    canvas: dom.canvas,
    palette: dom.palette,
    paletteList: dom.paletteList,
    editor: dom.editor,
    compatibleSockets,
    onDragStart: clearSelection,
    isLocked: () => running || dom.canvas.hidden,
    createPaletteBlock: (type) => buildBlock(createBlock(type, 0)),
    lift(id) {
        dragSnapshot = JSON.parse(JSON.stringify(program));
        dragTail = tree.liftTail(program, id);
        render();
    },
    onDrop({ source, mode, slot }) {
        if (mode === 'value') {
            clearSelection();
            setStatus(`Вставлено «${valueLabel(source.value)}».`);
            insertValue(slot, source.value);
            return;
        }
        if (source.kind === 'palette') {
            if (mode === 'snap') insertNew(source.type, slot);
            return;
        }
        if (mode === 'snap') tree.insertAt(program, dragTail, slot);
        if (!finishEdit(dragSnapshot)) return;
        if (mode === 'delete') setStatus(`Видалено блоків: ${tree.countBlocks(dragTail)}. Кнопка «Скасувати» (↶) поверне їх.`);
    },
    onCancel(source) {
        if (source.kind !== 'block') return;
        program = dragSnapshot;
        render();
    },
});

/** Нові блоки з палітри йтимуть у вкладений список блока id; null — у кінець програми. */
function setTarget(id, index = 0) {
    const lists = id === null ? [] : blockDefinitions[tree.locate(program, id).block.type].lists;
    const next = id === null ? null : { parentId: id, listKey: lists[index].key };
    if (target?.parentId === next?.parentId && target?.listKey === next?.listKey) return;
    target = next;
    render();
    if (lists.length > 1) setStatus(`Нові блоки додаються ${index === 0 ? 'в «якщо»' : 'в «інакше»'}.`);
}

dom.canvas.addEventListener('click', (event) => {
    if (running || dragController.shouldSuppressClick() || event.target.closest('input, button, a, .expr')) return;
    const el = event.target.closest('.blk-loop');
    // Список вибирає остання шапка блока («якщо» чи «інакше»), вище від якої не торкнулися.
    const index = el ? [...el.children].filter((child) => child.classList.contains('blk-head'))
        .findLastIndex((head) => head.getBoundingClientRect().top <= event.clientY) : -1;
    setTarget(el ? Number(el.dataset.blockId) : null, Math.max(0, index));
});

dom.canvas.addEventListener('keydown', (event) => {
    const el = event.target;
    if (running || !el.dataset.blockId) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const id = Number(el.dataset.blockId);
    const actions = {
        ArrowUp: () => commit(() => tree.shiftBlock(program, id, -1)),
        ArrowDown: () => commit(() => tree.shiftBlock(program, id, 1)),
        Delete: () => commit(() => tree.removeBlock(program, id)),
        Backspace: () => commit(() => tree.removeBlock(program, id)),
        Escape: () => commit(() => tree.moveOut(program, id)),
        Enter: () => {
            const { lists } = blockDefinitions[tree.locate(program, id).block.type];
            if (lists) {
                // Повторний Enter переходить до наступної гілки: «якщо» → «інакше» → «якщо».
                const current = target?.parentId === id ? lists.findIndex(({ key }) => key === target.listKey) : -1;
                setTarget(id, (current + 1) % lists.length);
            } else el.querySelector('.blk-field')?.focus();
        },
    };
    if (!actions[event.key]) return;
    event.preventDefault();
    actions[event.key]();
    blockElement(id)?.focus();
});

// Масштаб і палітра стосуються лише вигляду. Вони не змінюють файл чи історію програми.
const paletteToggle = byId('palette-toggle');
paletteToggle.addEventListener('click', () => {
    if (dragController.isDragging()) return;
    closePopover();
    dom.palette.hidden = !dom.palette.hidden;
    paletteToggle.setAttribute('aria-expanded', String(!dom.palette.hidden));
    if (!dom.palette.hidden) {
        syncShapes(dom.paletteList);
        markCurrentGroup();
    }
    syncShapes(dom.canvas);
});

const zoomLevels = [75, 85, 100, 115, 130, 150];
const defaultZoom = zoomLevels.indexOf(100);
let zoomIndex = defaultZoom;
const zoomIn = byId('zoom-in');
const zoomOut = byId('zoom-out');
const zoomReset = byId('zoom-reset');

function setZoom(index) {
    if (dragController.isDragging() || index === zoomIndex) return;
    closePopover();
    const { canvas } = dom;
    const ratio = zoomLevels[index] / zoomLevels[zoomIndex];
    const left = canvas.scrollLeft * ratio;
    const top = canvas.scrollTop * ratio;
    zoomIndex = index;
    canvas.style.setProperty('--block-zoom', String(zoomLevels[index] / 100));
    zoomReset.textContent = zoomLevels[index] + '%';
    zoomReset.setAttribute('aria-label', `Масштаб ${zoomLevels[index]}%. Відновити 100%`);
    zoomOut.disabled = index === 0;
    zoomIn.disabled = index === zoomLevels.length - 1;
    syncShapes(canvas);
    canvas.scrollTo(left, top);
}

zoomOut.addEventListener('click', () => setZoom(zoomIndex - 1));
zoomIn.addEventListener('click', () => setZoom(zoomIndex + 1));
zoomReset.addEventListener('click', () => setZoom(defaultZoom));

dom.run.addEventListener('click', start);
dom.step.addEventListener('click', step);
dom.stop.addEventListener('click', () => stage.stop());
dom.undo.addEventListener('click', () => restore(undo));
dom.redo.addEventListener('click', () => restore(redo));
dom.clear.addEventListener('click', () => {
    if (commit(() => { program.length = 0; })) {
        stage.reset();
        setStatus('Програму очищено. Її можна повернути кнопкою «Скасувати».');
    }
});

/** 'stage' існує лише на телефоні; на ширшому екрані полотно видно завжди. */
function showView(view) {
    closePopover();
    document.body.dataset.view = view;
    dom.canvas.hidden = view === 'code';
    byId('code-panel').hidden = view !== 'code';
    for (const [name, tab] of [['blocks', dom.tabBlocks], ['code', dom.tabCode], ['stage', dom.tabStage]]) {
        tab.setAttribute('aria-selected', String(name === view));
    }
    if (view === 'blocks') syncShapes(dom.canvas);
}
dom.tabBlocks.addEventListener('click', () => showView('blocks'));
dom.tabCode.addEventListener('click', () => showView('code'));
dom.tabStage.addEventListener('click', () => showView('stage'));
compact.addEventListener('change', () => {
    if (!compact.matches && document.body.dataset.view === 'stage') showView('blocks');
});

dom.copy.addEventListener('click', async () => {
    try {
        await copyTextToClipboard(buildProgramCode(program).code);
        setStatus('Код скопійовано.');
    } catch {
        setStatus('Не вдалося скопіювати. Виділи код і скопіюй вручну.', true);
    }
});

const hasUnsavedChanges = () => program.length > 0 && serializeProgram(program) !== savedText;

function saveToFile() {
    if (program.length === 0) {
        setStatus('Спочатку додай хоча б один блок.');
        return;
    }
    const text = serializeProgram(program);
    // Файл, який потім не відкриється, гірший за відмову.
    const { error } = readProgram(text);
    if (error) {
        setStatus(`Не вдалося зберегти. ${error}`, true);
        return;
    }
    downloadText(programFileName(), text);
    savedText = text;
    setStatus('Програму збережено у файл.');
}

async function openFromFile(file) {
    if (file.size > MAX_FILE_BYTES) {
        setStatus('Файл завеликий. Обери файл .json, збережений у цьому редакторі.', true);
        return;
    }
    let text;
    try {
        text = await readText(file);
    } catch {
        setStatus(FILE_ERRORS.DAMAGED, true);
        return;
    }
    if (running) return;
    const opened = readProgram(text, nextId);
    if (opened.error) {
        setStatus(opened.error, true);
        return;
    }
    if (hasUnsavedChanges() && !window.confirm('Замінити твою програму програмою з файлу? Незбережені зміни можна буде повернути кнопкою «Скасувати».')) return;
    const hadProgram = program.length > 0;
    if (!commit(() => { program = opened.program; })) return;
    nextId = opened.nextId;
    savedText = serializeProgram(program);
    stage.reset();
    showView('blocks');
    dom.canvas.scrollTo(0, 0);
    setStatus([
        'Програму відкрито.',
        opened.corrected && 'Деякі значення у файлі були непридатні, їх замінено.',
        hadProgram && 'Попередню можна повернути кнопкою «Скасувати».',
    ].filter(Boolean).join(' '));
}

dom.files.addEventListener('click', () => openListPopover({
    anchor: dom.files,
    label: 'Файли',
    isMenu: true,
    items: [
        { label: 'Відкрити з файлу', onSelect: () => { dom.files.focus(); dom.openInput.click(); } },
        { label: 'Зберегти у файл', onSelect: () => { dom.files.focus(); saveToFile(); } },
    ],
}));
dom.openInput.addEventListener('change', () => {
    const [file] = dom.openInput.files;
    // Без цього той самий файл не можна було б відкрити вдруге.
    dom.openInput.value = '';
    if (file) openFromFile(file);
});

// Сама програма ніде не зберігається, тому перед закриттям сторінки перепитуємо.
window.addEventListener('beforeunload', (event) => {
    if (hasUnsavedChanges()) event.preventDefault();
});

clearHistory();
buildPalette();
render();
