import { ModalScene } from './modal-scene.js';
import { t } from '../i18n/index.js';
import { createAnimal, createIcon } from '../ui/illustrations.js';
import { createVoiceButton } from '../ui/voice-button.js';
import { getVoiceUrl } from '../tasks/task-voice.js';

export class IntroScene extends ModalScene {
    constructor(deps) {
        super({
            ...deps,
            title: t('intro.title'),
            text: '',
            buttonLabel: t('intro.button')
        });

        this.sceneManager = deps.sceneManager;
        this.createGameScene = deps.createGameScene;
        this.onStart = deps.onStart ?? null;
        this.introList = null;
    }

    init() {
        super.init();
        this.dom.dialogTitle.classList.add('dialog-title--intro');
        this.dom.dialogTitle.prepend(createAnimal('snailFriend'));
        this.dom.dialogText.classList.add('sr-only');
        this.dom.dialogBtn.prepend(createIcon('play'));

        const rawText = t('intro.text');
        const list = document.createElement('ul');
        list.className = 'intro-list';
        this.introList = list;

        const icons = ['walk', 'apple', 'star'];
        rawText.split('\n').forEach((line, index) => {
            const item = document.createElement('li');
            item.append(createIcon(icons[index]), line);
            list.appendChild(item);
        });

        this.dom.dialogContent.appendChild(list);

        // Правила вголос — для дітей, які ще не читають.
        this.voice = createVoiceButton(getVoiceUrl('intro'));
        this.voice.button.classList.add('dialog-listen--intro');
        this.dom.dialogContent.prepend(this.voice.button);
    }

    destroy() {
        this.voice?.stop();
        this.voice?.button.remove();
        this.voice = null;
        if (this.introList) {
            this.introList.remove();
            this.introList = null;
        }
        this.dom.dialogTitle.classList.remove('dialog-title--intro');
        this.dom.dialogText.classList.remove('sr-only');
        this.dom.dialogText.textContent = '';
        super.destroy();
    }

    handleAction() {
        // Start music here — we're inside a user-gesture, so AudioContext can unlock
        this.onStart?.();
        this.sceneManager.pop();
        this.sceneManager.push(this.createGameScene());
    }
}
