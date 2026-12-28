/**
 * Перетягування блоків на pointer events: одна реалізація для миші, дотику й пера.
 *
 * Модель (власна реалізація; математика зчеплення — core/snap.js, списки — core/workspace.js):
 *  - pointerdown запам’ятовує джерело: блок палітри або блок у програмі;
 *  - перетягування починається після зсуву ≥ DRAG_THRESHOLD px, інакше це клік;
 *  - палець на палітрі: рух уздовж неї гортає список, рух убік від неї тягне блок;
 *    з гортання можна перейти в перетягування, не відриваючи пальця. Браузер тут
 *    не допоможе: почавши гортати сам, він забирає жест і скасовує pointer-події;
 *  - палець на блоці довгої програми: рух угору чи вниз гортає полотно до кінця жесту
 *    (палітра-смітник поруч, тож гортання не може стати видаленням); щоб узяти блок,
 *    його тягнуть убік або притримують HOLD_DELAY мс;
 *  - беремо «хвіст» (блок і всі під ним у тому ж списку); оригінали зникають
 *    з моделі, під курсором — «привид»;
 *  - точки зчеплення збираються з DOM один раз на початку (у координатах вмісту
 *    полотна); магніт обирає точку за відстанню від кута «привида» з гістерезисом;
 *  - позначка зчеплення лежить поверх полотна і не змінює розміри програми;
 *  - відпускання: на точку → вставка; на палітру → видалення;
 *    повз точки або Esc → скасування (блоки повертаються на місце).
 */
import {
  SNAP_RADIUS, SNAP_RADIUS_TOUCH, connectionPointsFromLists, findSnapTarget, nearestSocket, snapKey,
} from '../core/snap.js';
import { syncShapes } from './blockView.js';

export const DRAG_THRESHOLD = 6;
/** Рух на палітрі тягне блок, якщо відхилився від напрямку гортання більш як на ~22°. */
const PULL_RATIO = 0.4;
/** Гортання стає перетягуванням, коли палець відійшов від лінії гортання на стільки px. */
const PULL_DISTANCE = 20;
/** Стільки мс притримати блок на полотні, щоб узяти його, а не гортати програму. */
const HOLD_DELAY = 300;
const EDGE_ZONE = 44;
const EDGE_DELAY = 250;
const MAX_SCROLL_SPEED = 18;

const INTERACTIVE = 'input, button, select, textarea, [contenteditable="true"]';
const GRIP = '.blk-head, .blk-shape path';

export function createDragController({
  canvas,
  palette,
  paletteList,
  editor,
  isLocked,
  lift,
  createPaletteBlock,
  compatibleSockets,
  onDragStart,
  onDrop,
  onCancel,
  onSnap,
}) {
  let candidate = null;
  let session = null;
  let suppressClickUntil = 0;
  let scrollFrame = 0;
  let glideFrame = 0;

  // ── Допоміжне ────────────────────────────────────────────────────────────

  function stripGhost(root) {
    root.querySelectorAll('[data-block-id]').forEach((node) => {
      node.removeAttribute('data-block-id');
    });
    root.querySelectorAll('[tabindex]').forEach((node) => node.removeAttribute('tabindex'));
    root.querySelectorAll('input, button').forEach((node) => { node.tabIndex = -1; });
  }

  function collectTailClones(el) {
    const clones = [];
    for (let node = el; node; node = node.nextElementSibling) {
      if (node.classList.contains('blk')) clones.push(node.cloneNode(true));
    }
    return clones;
  }

  /** Точки зчеплення з DOM у координатах вмісту полотна. */
  function buildPoints() {
    const origin = canvas.getBoundingClientRect();
    const toX = (rectX) => rectX - origin.left + canvas.scrollLeft;
    const toY = (rectY) => rectY - origin.top + canvas.scrollTop;
    const lists = [];
    for (const list of canvas.querySelectorAll('.blk-list')) {
      const owner = 'main';
      const parentId = list.dataset.parent ? Number(list.dataset.parent) : null;
      const rect = list.getBoundingClientRect();
      const kids = [...list.children]
        .filter((child) => child.classList.contains('blk'))
        .map((kid) => {
          const kidRect = kid.getBoundingClientRect();
          return { left: toX(kidRect.left), top: toY(kidRect.top), bottom: toY(kidRect.bottom) };
        });
      lists.push({
        owner,
        parentId,
        listKey: list.dataset.listKey,
        rect: { left: toX(rect.left), top: toY(rect.top) },
        kids,
      });
    }
    return connectionPointsFromLists(lists);
  }

  function measureSockets(elements) {
    const rect = canvas.getBoundingClientRect();
    const dx = canvas.scrollLeft - rect.left;
    const dy = canvas.scrollTop - rect.top;
    return [...elements].map((el) => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { el, left: left + dx, top: top + dy, right: right + dx, bottom: bottom + dy };
    });
  }

  function socketUnderPointer(rect) {
    const { pointer, sockets, bounds, coarse } = session;
    const hit = document.elementFromPoint(pointer.x, pointer.y);
    const direct = hit?.closest('[data-socket]');
    // Не підміняємо несумісне гніздо чи назву змінної сусіднім полем.
    if (direct) return sockets.has(direct) ? direct : null;
    if (!coarse || !hit || !canvas.contains(hit) || hit.closest(INTERACTIVE)) return null;
    const { scrollLeft, scrollTop, clientWidth, clientHeight, clientLeft, clientTop } = canvas;
    const left = scrollLeft + clientLeft;
    const top = scrollTop + clientTop;
    const viewport = { left, top, right: left + clientWidth, bottom: top + clientHeight };
    const position = { x: pointer.x - rect.left + scrollLeft, y: pointer.y - rect.top + scrollTop };
    return nearestSocket(bounds, position, viewport)?.el ?? null;
  }

  function positionMarker(slot, rect) {
    const { marker } = session;
    if (!slot) {
      marker.hidden = true;
      return;
    }
    const x = rect.left + slot.x - canvas.scrollLeft;
    const y = rect.top + slot.y - canvas.scrollTop;
    const width = rect.left + canvas.clientLeft + canvas.clientWidth - x;
    const top = rect.top + canvas.clientTop;
    marker.hidden = x < rect.left + canvas.clientLeft || width < 10 || y < top || y > top + canvas.clientHeight;
    if (marker.hidden) return;
    marker.style.transform = `translate(${x}px, ${y}px)`;
    marker.style.maxWidth = `${width}px`;
  }

  // ── Життєвий цикл ────────────────────────────────────────────────────────

  function cleanupListeners() {
    window.clearTimeout(candidate?.holdTimer);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onPointerCancel);
    canvas.removeEventListener('scroll', updateDrag);
    window.removeEventListener('scroll', updateDrag);
  }

  /** Програма гортається пальцем лише вниз і вгору; null — вона вміщується на полотні. */
  const canvasAxis = () => (canvas.scrollHeight > canvas.clientHeight + 1 ? 'y' : null);

  /** Напрямок, у якому палітра зараз гортається, або null, якщо все вміщується. */
  function paletteAxis() {
    if (paletteList.scrollWidth > paletteList.clientWidth + 1) {
      if (getComputedStyle(paletteList).overflowX !== 'hidden') return 'x';
    }
    return paletteList.scrollHeight > paletteList.clientHeight + 1 ? 'y' : null;
  }

  /** true, якщо рух пішов на гортання, а не на перетягування блока. */
  function scrollByFinger(event, dx, dy) {
    const { axis, scroller } = candidate;
    if (!axis) return candidate.locked;
    const along = Math.abs(axis === 'x' ? dx : dy);
    const across = Math.abs(axis === 'x' ? dy : dx);
    const pulled = scroller === canvas ? !candidate.scrolling && across > along : candidate.scrolling ? across >= PULL_DISTANCE && across > along * PULL_RATIO : across > along * PULL_RATIO;
    if (pulled && !candidate.locked) return false;
    window.clearTimeout(candidate.holdTimer);
    candidate.scrolling = true;
    const position = axis === 'x' ? event.clientX : event.clientY;
    const delta = candidate.last - position;
    const elapsed = Math.max(1, event.timeStamp - candidate.lastTime);
    candidate.velocity = 0.6 * (delta / elapsed) + 0.4 * candidate.velocity;
    candidate.last = position;
    candidate.lastTime = event.timeStamp;
    scroller[axis === 'x' ? 'scrollLeft' : 'scrollTop'] += delta;
    return true;
  }

  /** Після швидкого руху список ще трохи котиться, як під час звичайного гортання. */
  function glide({ axis, scroller, velocity, lastTime }, now) {
    if (now - lastTime > 60) return;
    const property = axis === 'x' ? 'scrollLeft' : 'scrollTop';
    let speed = velocity;
    let previous = performance.now();
    const step = (time) => {
      const elapsed = Math.max(0, time - previous);
      previous = time;
      scroller[property] += speed * elapsed;
      speed *= Math.exp(-elapsed / 220);
      glideFrame = Math.abs(speed) > 0.03 ? window.requestAnimationFrame(step) : 0;
    };
    glideFrame = window.requestAnimationFrame(step);
  }

  function clearCandidate() {
    candidate = null;
  }

  function endSession() {
    if (!session) return;
    window.cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
    session.socket?.classList.remove('is-over');
    for (const el of session.sockets) el.classList.remove('can-insert');
    session.marker.remove();
    session.ghost.remove();
    document.body.classList.remove('is-dragging');
    palette.classList.remove('is-bin');
    delete palette.dataset.deleteHint;
    canvas.classList.remove('is-drop-target');
    session = null;
  }

  function startDrag(event) {
    const { source, el, offset } = candidate;
    onDragStart();
    const sockets = new Set(source.value ? compatibleSockets(source.value) : []);
    for (const socket of sockets) socket.classList.add('can-insert');
    // Внутрішній zoom програми відсутній на привиді, який живе в body.
    const scale = source.kind === 'block' && el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;

    const ghost = document.createElement('div');
    ghost.className = 'blk-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('inert', '');

    if (source.kind === 'block') {
      const clones = collectTailClones(el);
      ghost.append(...clones);
      stripGhost(ghost);
      lift(source.id);
    } else {
      ghost.appendChild(source.value ? el.cloneNode(true) : createPaletteBlock(source.type));
    }
    document.body.appendChild(ghost);
    syncShapes(ghost);
    const dragCount = ghost.querySelectorAll('.blk').length;
    palette.dataset.deleteHint = dragCount === 1
      ? 'Відпусти, щоб видалити блок'
      : 'Відпусти, щоб видалити весь стос';

    const marker = document.createElement('div');
    marker.className = 'blk-insert-marker';
    marker.setAttribute('aria-hidden', 'true');
    marker.hidden = true;
    document.body.appendChild(marker);
    session = {
      source,
      ghost,
      marker,
      offset,
      scale,
      sockets,
      bounds: measureSockets(sockets),
      points: source.value ? [] : buildPoints(),
      height: ghost.offsetHeight * scale,
      pointer: { x: event.clientX, y: event.clientY },
      coarse: event.pointerType === 'touch' || event.pointerType === 'pen',
      mode: 'none',
      slot: null,
      slotKey: '',
    };
    document.body.classList.add('is-dragging');
    window.addEventListener('keydown', onKeyDown, true);
    canvas.addEventListener('scroll', updateDrag, { passive: true });
    window.addEventListener('scroll', updateDrag, { passive: true });
    updateDrag();
  }

  function updateDrag() {
    if (!session) return;
    const { pointer, offset, ghost, points } = session;
    const left = pointer.x - offset.x;
    const top = pointer.y - offset.y;
    const liftValue = session.coarse && session.source.value ? session.height + 8 : 0;
    ghost.style.transform = `translate(${left}px, ${top - liftValue}px) rotate(-2deg) scale(${session.scale})`;

    const canvasRect = canvas.getBoundingClientRect();
    const paletteRect = palette.getBoundingClientRect();
    const overPalette = paletteRect.width > 0 && paletteRect.height > 0
      && pointer.x >= paletteRect.left && pointer.x <= paletteRect.right
      && pointer.y >= paletteRect.top && pointer.y <= paletteRect.bottom;
    const overCanvas = pointer.x >= canvasRect.left && pointer.x <= canvasRect.right
      && pointer.y >= canvasRect.top && pointer.y <= canvasRect.bottom;

    const deleting = overPalette && session.source.kind === 'block';
    palette.classList.toggle('is-bin', deleting);
    ghost.classList.toggle('is-deleting', deleting);
    canvas.classList.toggle('is-drop-target', overCanvas);

    if (session.source.value) {
      const socket = overCanvas ? socketUnderPointer(canvasRect) : null;
      if (socket === session.socket) return;
      session.socket?.classList.remove('is-over');
      socket?.classList.add('is-over');
      session.socket = socket;
      session.slot = socket;
      session.mode = socket ? 'value' : 'none';
      return;
    }
    session.slot = null;
    if (overPalette) {
      session.mode = 'delete';
    } else if (overCanvas) {
      const contentX = left - canvasRect.left + canvas.scrollLeft;
      const contentY = top - canvasRect.top + canvas.scrollTop;
      const scale = canvas.offsetWidth > 0 ? canvasRect.width / canvas.offsetWidth : 1;
      const slot = findSnapTarget(
        points,
        { x: contentX, y: contentY, height: session.height },
        {
          radius: session.coarse ? SNAP_RADIUS_TOUCH : SNAP_RADIUS,
          previousKey: session.slotKey,
          scale,
        },
      );
      if (slot) {
        session.mode = 'snap';
        session.slot = slot;
      } else {
        session.mode = 'none';
      }
    } else {
      session.mode = 'none';
    }
    session.slotKey = session.slot ? snapKey(session.slot) : '';
    positionMarker(session.slot, canvasRect);
  }

  function autoScroll(time) {
    if (!session) return;
    const rect = canvas.getBoundingClientRect();
    const { x, y } = session.pointer;
    let canvasDelta = 0;
    let pageDelta = 0;
    const inside = x >= rect.left && x <= rect.right;
    if (inside && y >= rect.top && y < rect.top + EDGE_ZONE) {
      canvasDelta = -MAX_SCROLL_SPEED * ((rect.top + EDGE_ZONE - y) / EDGE_ZONE);
    } else if (inside && y <= rect.bottom && y > rect.bottom - EDGE_ZONE) {
      canvasDelta = MAX_SCROLL_SPEED * ((y - (rect.bottom - EDGE_ZONE)) / EDGE_ZONE);
    }
    if (y < EDGE_ZONE) pageDelta = -MAX_SCROLL_SPEED * ((EDGE_ZONE - y) / EDGE_ZONE);
    else if (y > window.innerHeight - EDGE_ZONE) pageDelta = MAX_SCROLL_SPEED * ((y - (window.innerHeight - EDGE_ZONE)) / EDGE_ZONE);

    // Перетин краю на шляху від палітри не має зрушувати ціль під пальцем.
    // Гортаємо лише після зупинки біля краю, доки не підсвічено гніздо.
    if (session.coarse) {
      const direction = session.socket ? 0 : Math.sign(canvasDelta || pageDelta);
      if (direction !== session.edgeDirection) {
        session.edgeDirection = direction;
        session.edgeSince = time;
      }
      if (!direction || time - session.edgeSince < EDGE_DELAY) {
        canvasDelta = 0;
        pageDelta = 0;
      }
    }

    const previousCanvasScroll = canvas.scrollTop;
    const previousPageScroll = window.scrollY;
    if (canvasDelta !== 0) canvas.scrollTop += canvasDelta;
    if (pageDelta !== 0) window.scrollBy(0, pageDelta);
    if (canvas.scrollTop !== previousCanvasScroll || window.scrollY !== previousPageScroll) updateDrag();
    scrollFrame = window.requestAnimationFrame(autoScroll);
  }

  function finish(commit) {
    const finished = session;
    cleanupListeners();
    clearCandidate();
    suppressClickUntil = performance.now() + 350;
    if (!finished) return;
    window.cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
    const result = { source: finished.source, mode: finished.mode, slot: finished.slot };

    endSession();
    if (!commit || result.mode === 'none') {
      onCancel(result.source);
      return;
    }
    onDrop(result);
    if (result.mode === 'snap') onSnap?.();
  }

  // ── Обробники подій ──────────────────────────────────────────────────────

  function take(event) {
    window.clearTimeout(candidate.holdTimer);
    startDrag(event);
    scrollFrame = window.requestAnimationFrame(autoScroll);
  }

  function onPointerMove(event) {
    if (!candidate || event.pointerId !== candidate.pointerId) return;
    const dx = event.clientX - candidate.startX;
    const dy = event.clientY - candidate.startY;
    if (!session) {
      if (!candidate.scrolling && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (candidate.scroller && scrollByFinger(event, dx, dy)) return;
      take(event);
      return;
    }
    event.preventDefault();
    session.pointer = { x: event.clientX, y: event.clientY };
    updateDrag();
  }

  function onPointerUp(event) {
    if (!candidate || event.pointerId !== candidate.pointerId) return;
    if (!session) {
      if (candidate.scrolling) {
        suppressClickUntil = performance.now() + 350;
        glide(candidate, event.timeStamp);
      }
      cleanupListeners();
      clearCandidate();
      return;
    }
    session.pointer = { x: event.clientX, y: event.clientY };
    updateDrag();
    finish(true);
  }

  function onPointerCancel(event) {
    if (event?.pointerId !== undefined && candidate && event.pointerId !== candidate.pointerId) return;
    if (!session) {
      cleanupListeners();
      clearCandidate();
      return;
    }
    finish(false);
  }

  function onKeyDown(event) {
    if (event.key === 'Escape' && session) {
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    }
  }

  function begin(event, source, el) {
    const touch = event.pointerType !== 'mouse';
    const locked = isLocked();
    // Під час виконання палітру й програму все одно можна гортати пальцем.
    if (candidate || session || (locked && !touch)) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // Новий дотик не є залишковим click після попереднього жесту.
    suppressClickUntil = 0;
    const rect = el.getBoundingClientRect();
    const fromPalette = source.kind === 'palette';
    const axis = touch ? (fromPalette ? paletteAxis() : canvasAxis()) : null;
    candidate = {
      source,
      el,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offset: { x: event.clientX - rect.left, y: event.clientY - rect.top },
      scroller: touch ? (fromPalette ? paletteList : canvas) : null,
      locked,
      axis,
      scrolling: false,
      last: axis === 'x' ? event.clientX : event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
    };
    if (axis && !fromPalette && !locked) {
      const { clientX, clientY, pointerType } = event;
      candidate.holdTimer = window.setTimeout(() => take({ clientX, clientY, pointerType }), HOLD_DELAY);
    }
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', onPointerCancel);
  }

  editor.addEventListener('dragstart', (event) => event.preventDefault());

  // Притримування пальцем бере блок, а не відкриває меню браузера.
  canvas.addEventListener('contextmenu', (event) => {
    if (candidate?.scroller) event.preventDefault();
  });

  canvas.addEventListener('pointerdown', (event) => {
    window.cancelAnimationFrame(glideFrame);
    const el = event.target.closest('.blk');
    if (!el || el.dataset.hat) return;
    if (event.target.closest(INTERACTIVE)) return;
    if (event.target.closest(GRIP)?.closest('.blk') !== el) return;
    begin(event, { kind: 'block', id: Number(el.dataset.blockId) }, el);
  });

  palette.addEventListener('pointerdown', (event) => {
    window.cancelAnimationFrame(glideFrame);
    const el = event.target.closest('.blk-palette');
    if (!el) return;
    const value = el.dataset.expression ? JSON.parse(el.dataset.expression) : null;
    begin(event, { kind: 'palette', type: el.dataset.paletteType, value }, el);
  });

  return {
    /** true одразу після перетягування: клік, що за ним іде, треба проігнорувати. */
    shouldSuppressClick: () => performance.now() < suppressClickUntil,
    isDragging: () => Boolean(session),
  };
}
