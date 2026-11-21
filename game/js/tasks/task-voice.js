/**
 * Запис для завдання. Кожен тип задає `voiceKey` явно: або спільний ключ
 * (`shapePattern`, `oddOneOut`…), або id задачі, якщо запитання власне.
 * Раніше ключ шукали за текстом інструкції — зміна тексту мовчки ламала озвучку.
 */
export function getTaskVoice(task) {
    const key = task?.voiceKey;
    return key ? new URL(`../../assets/voice/${key}.mp3`, import.meta.url).href : null;
}

export function getVoiceUrl(key) {
    return new URL(`../../assets/voice/${key}.mp3`, import.meta.url).href;
}
