/** Обмін файлами з пристроєм: завантаження тексту й читання вибраного файлу. */

const twoDigits = (number) => String(number).padStart(2, '0');

/** «равлик-блоки-2026-12-24-14-35.json»: за датою легко знайти останню роботу. */
export function programFileName(date = new Date()) {
    const parts = [date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()].map(twoDigits);
    return `равлик-блоки-${date.getFullYear()}-${parts.join('-')}.json`;
}

export function downloadText(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.download = name;
    link.href = url;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Деякі браузери починають читати файл уже після кліку.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Текст файлу; помилка, якщо його не прочитати або це не UTF-8. */
export async function readText(file) {
    return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
}
