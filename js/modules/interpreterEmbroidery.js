// Embroidery (вишиванка) rendering helpers.
//
// drawEmbroideryStroke — малює хрестики вздовж відрізка (x1,y1)→(x2,y2).
// drawLinenBackground  — малює текстуру тканини на backgroundCanvas.

const LINEN_DEFAULT_BASE = '#f6edcf';
const LINEN_WARP = 'rgba(74, 55, 24, 0.14)';   // горизонтальні нитки
const LINEN_WEFT = 'rgba(255, 255, 255, 0.22)'; // вертикальні нитки
const THREAD_STEP  = 5;           // пікселів між нитками

/**
 * Малює хрестики (×) вздовж відрізка (x1,y1)→(x2,y2).
 * Розмір і відстань між хрестиками залежать від penSize.
 */
export function drawEmbroideryStroke(ctx, x1, y1, x2, y2, penSize) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 1e-6) return; // frames on 240 Hz screens move less than 1 px

    const half = Math.max(3, penSize * 1.5);
    const baseSpacing = Math.max(half * 3, penSize * 6);
    // При 45° хрестик займає half×√2 уздовж лінії замість half,
    // тому для однакового проміжку між хрестиками збільшуємо spacing
    // рівно на той геометричний коефіцієнт: (√2−1)/2 ≈ 0.21.
    const diagonalRatio = (Math.abs(dx) > 0 && Math.abs(dy) > 0)
        ? Math.min(Math.abs(dx), Math.abs(dy)) / Math.max(Math.abs(dx), Math.abs(dy))
        : 0;
    const spacing = baseSpacing * (1 + diagonalRatio * 0.21);

    // Одиничний вектор уздовж відрізка.
    const ux = dx / dist;
    const uy = dy / dist;

    // Проекція точки x1 на напрямок руху (від початку координат).
    // Хрестики розставляємо де (проекція) кратна spacing —
    // так позиції не залежать від того, як анімація розбиває рух на шматки.
    const phase = (x1 * ux + y1 * uy) % spacing;
    const firstOffset = ((spacing - phase) % spacing + spacing) % spacing;

    const savedWidth = ctx.lineWidth;
    ctx.lineWidth = Math.max(1, penSize * 0.6);

    for (let d = firstOffset; d <= dist + 0.5; d += spacing) {
        const px = x1 + ux * d;
        const py = y1 + uy * d;

        // перша діагональ ╲
        ctx.beginPath();
        ctx.moveTo(px - half, py - half);
        ctx.lineTo(px + half, py + half);
        ctx.stroke();

        // друга діагональ ╱
        ctx.beginPath();
        ctx.moveTo(px + half, py - half);
        ctx.lineTo(px - half, py + half);
        ctx.stroke();
    }

    ctx.lineWidth = savedWidth;
}

/**
 * Малює текстуру льону на фоновому canvas.
 * Викликається один раз при вмиканні режиму вишиванки.
 */
export function drawLinenBackground(backgroundCtx, width, height, baseColor = LINEN_DEFAULT_BASE) {
    // Базовий колір полотна
    backgroundCtx.fillStyle = baseColor || LINEN_DEFAULT_BASE;
    backgroundCtx.fillRect(0, 0, width, height);

    backgroundCtx.lineWidth = 1;

    // Горизонтальні нитки (основа)
    for (let y = 0; y < height; y += THREAD_STEP) {
        backgroundCtx.strokeStyle = (Math.floor(y / THREAD_STEP) % 2 === 0)
            ? LINEN_WARP
            : 'rgba(255, 255, 255, 0.10)';
        backgroundCtx.beginPath();
        backgroundCtx.moveTo(0, y + 0.5);
        backgroundCtx.lineTo(width, y + 0.5);
        backgroundCtx.stroke();
    }

    // Вертикальні нитки (уток) — трохи прозоріші
    backgroundCtx.globalAlpha = 0.32;
    for (let x = 0; x < width; x += THREAD_STEP) {
        backgroundCtx.strokeStyle = (Math.floor(x / THREAD_STEP) % 2 === 0)
            ? LINEN_WEFT
            : 'rgba(74, 55, 24, 0.06)';
        backgroundCtx.beginPath();
        backgroundCtx.moveTo(x + 0.5, 0);
        backgroundCtx.lineTo(x + 0.5, height);
        backgroundCtx.stroke();
    }

    backgroundCtx.globalAlpha = 1;
}
