import { t } from '../i18n/index.js';
import { createIcon } from './illustrations.js';

/**
 * Кнопка «Слухати» для локального запису.
 * @returns {{ button: HTMLButtonElement, audio: HTMLAudioElement, stop: () => void }}
 */
export function createVoiceButton(source, { onError } = {}) {
    const audio = new Audio(source);
    audio.preload = 'none';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dialog-listen';
    const label = document.createElement('span');
    const setPlaying = (playing) => {
        label.textContent = t(playing ? 'dialog.stopListeningShort' : 'dialog.listen');
        button.setAttribute('aria-label', t(playing ? 'dialog.stopListening' : 'dialog.listen'));
    };
    const fail = () => {
        setPlaying(false);
        onError?.();
    };

    setPlaying(false);
    button.append(createIcon('sound'), label);
    button.addEventListener('click', () => {
        if (!audio.paused) {
            audio.pause();
            audio.currentTime = 0;
            return;
        }
        audio.play().catch((error) => {
            if (error.name !== 'AbortError') fail();
        });
    });
    audio.addEventListener('playing', () => setPlaying(true));
    audio.addEventListener('pause', () => setPlaying(false));
    audio.addEventListener('ended', () => setPlaying(false));
    audio.addEventListener('error', fail);

    return { button, audio, stop: () => audio.pause() };
}
