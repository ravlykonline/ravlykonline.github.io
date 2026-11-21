import { ModalScene } from './modal-scene.js';
import { HUDController } from '../ui/hud-controller.js';
import { t } from '../i18n/index.js';
import { TaskRegistry } from '../tasks/task-registry.js';
import { RewardEffects } from '../ui/reward-effects.js';
import { createAnimal } from '../ui/illustrations.js';
import { createVoiceButton } from '../ui/voice-button.js';
import { getTaskVoice } from '../tasks/task-voice.js';

export class DialogScene extends ModalScene {
    constructor(deps) {
        const { npc } = deps;

        super({
            ...deps,
            title: npc.name,
            text: npc.activeTask.instructions,
            buttonLabel: t('dialog.back'),
            announceText: ''
        });

        this.npc = npc;
        this.eventBus = deps.eventBus;
        this.sceneManager = deps.sceneManager;
        this.isSolved = false;
    }

    init() {
        super.init();

        this.dom.dialogLayer.classList.add('task-dialog');
        this.dom.dialogTitle.prepend(createAnimal(this.npc.type));
        // Поки завдання не розв'язано, «Повернутися» — другорядна дія, щоб не відволікала від задачі.
        this.dom.dialogBtn.classList.add('dialog-btn--secondary');

        this.setStatus('');
        TaskRegistry.renderTask({
            task: this.npc.activeTask,
            container: this.dom.dialogContent,
            setStatus: this.setStatus.bind(this),
            onSolved: this.handleSolved.bind(this)
        });
        this.addVoiceButton();
    }

    addVoiceButton() {
        const source = getTaskVoice(this.npc.activeTask);
        if (!source) return;

        const voice = createVoiceButton(source, {
            onError: () => {
                if (this.voice === voice && !this.isSolved) this.setStatus(t('dialog.audioUnavailable'), 'error');
            }
        });
        this.voice = voice;
        const summary = this.dom.dialogText.closest('.dialog-summary');
        if (summary) summary.append(voice.button);
        else this.dom.dialogContent.prepend(voice.button);
    }

    setStatus(message, kind = 'info') {
        if (!this.dom.dialogStatus) {
            return;
        }

        this.dom.dialogStatus.textContent = message;
        this.dom.dialogStatus.className = `dialog-status dialog-status--${kind}`;
    }

    showExplanation() {
        const text = this.npc.activeTask.explanation;
        if (!text) return;
        const explanation = document.createElement('p');
        explanation.className = 'task-explanation';
        explanation.textContent = text;
        this.dom.dialogContent.append(explanation);
    }

    /**
     * @param {{ revealed?: boolean }} result revealed — відповідь показала гра після кількох помилок.
     *   Тоді зірочки немає: звір дасть нове завдання пізніше, і дитина ще зможе її заробити.
     */
    handleSolved({ revealed = false } = {}) {
        if (this.isSolved) {
            return;
        }

        this.isSolved = true;
        this.voice?.stop();
        this.dom.dialogBtn.classList.remove('dialog-btn--secondary');
        this.dom.dialogBtn.textContent = t('dialog.complete');
        this.dom.dialogBtn.focus({ preventScroll: true });
        this.showExplanation();

        if (revealed) {
            // Наступне відкриття візьме нове завдання (використаний id уже в session.usedTaskIds).
            this.npc.activeTask = null;
            this.setStatus(t('taskUi.revealedNoStar'), 'info');
            this.announcer.announce(t('announcer.puzzleRevealed', { name: this.npc.name }), 'assertive');
            return;
        }

        this.npc.completed = true;
        this.npc.isNearby = false;
        this.setStatus(t('taskUi.successWithStar'), 'success');
        RewardEffects.showStarCelebration();
        HUDController.setContext(t('announcer.puzzleCompleted', { name: this.npc.name }));
        HUDController.setNearbyNpc(null);
        HUDController.setObjective(t('hud.objectiveText'));

        this.eventBus.emit('puzzle:completed', { npcId: this.npc.id, stars: this.npc.activeTask.reward?.stars ?? 1 });
        this.announcer.announce(t('announcer.puzzleCompleted', { name: this.npc.name }), 'assertive');
    }

    destroy() {
        this.voice?.stop();
        this.voice?.button.remove();
        this.voice = null;
        this.dom.dialogBtn.classList.remove('dialog-btn--secondary');
        this.dom.dialogLayer.classList.remove('task-dialog');
        super.destroy();
    }

    handleAction() {
        this.sceneManager.pop();
    }
}
