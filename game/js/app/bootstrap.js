import { EventBus } from '../core/event-bus.js';
import { Announcer } from '../core/announcer.js';
import { Input } from '../core/input.js';
import { DOM } from '../core/dom.js';
import { applyDocumentTranslations, t } from '../i18n/index.js';
import { createLevelConfig } from '../core/config.js';
import { LevelData } from '../game/level-data.js';
import { SceneManager } from '../scenes/scene-manager.js';
import { IntroScene } from '../scenes/intro-scene.js';
import { GameScene } from '../scenes/game-scene.js';
import { ScoreSystem } from '../systems/score-system.js';
import { FontModeController } from '../ui/font-mode.js';
import { HUDController } from '../ui/hud-controller.js';
import { ThemeModeController } from '../ui/theme-mode.js';
import { MusicController } from '../ui/music-controller.js';
import { WinScene } from '../scenes/win-scene.js';
import { LevelCompleteScene } from '../scenes/level-complete-scene.js';
import { Joystick } from '../ui/joystick.js';
import { installTouchGuard } from '../ui/touch-guard.js';

function resetSceneManager() {
    while (SceneManager.stack.length > 0) {
        SceneManager.pop();
    }
}

/**
 * Сумарний результат за всі пройдені рівні поточної сесії.
 * Живе лише в пам'яті вкладки: перезавантаження сторінки починає гру з нуля
 * (сесійна політика — див. README, розділ «Важлива політика»).
 */
function createCampaignTotals() {
    return { apples: 0, pears: 0, stars: 0 };
}

export function createGameScene(level = LevelData.level1) {
    return new GameScene({
        dom: DOM,
        input: Input,
        announcer: Announcer,
        eventBus: EventBus,
        sceneManager: SceneManager,
        level
    });
}

export function bootGame() {
    installTouchGuard();
    applyDocumentTranslations();
    Announcer.init();
    Announcer.t = t;
    Input.init(Announcer);
    HUDController.init({
        dom: DOM,
        onPause: () => SceneManager.active?.openPause?.(),
        onNearbyNpc: () => SceneManager.active?.interactWithNearbyNpc?.()
    });
    FontModeController.init({ dom: DOM });
    ThemeModeController.init({ dom: DOM });
    MusicController.init({ dom: DOM });
    Joystick.init();
    resetSceneManager();
    EventBus.reset();

    const campaignTotals = createCampaignTotals();

    /**
     * Запустити рівень: перезаписати лічильники під його цілі
     * і поставити свіжу GameScene замість поточної сцени.
     * @param {object} level
     */
    function startLevel(level) {
        const levelConfig = createLevelConfig(level);

        resetSceneManager();
        HUDController.setNextLevelAvailable(false);
        ScoreSystem.init({
            eventBus: EventBus,
            dom: DOM,
            totalApples: levelConfig.appleCount,
            totalPears: levelConfig.pearCount,
            totalStars: level.npcs.length,
            level
        });
        SceneManager.push(createGameScene(level));
        HUDController.expandTemporarily(2000);
    }

    // Підсумок рівня рахуємо в момент переходу далі: дитина могла ще погуляти й дозбирати.
    const addLevelToCampaign = () => {
        const { apples, pears, stars } = ScoreSystem.getSnapshot();
        campaignTotals.apples += apples;
        campaignTotals.pears += pears;
        campaignTotals.stars += stars;
    };

    // Дитина обрала «Ще погуляти тут»: закрити екран і показати «Далі ▸» у панелі.
    const stayOnLevel = (level) => {
        SceneManager.pop();
        HUDController.setNextLevelAvailable(true, () => showLevelFinish(level));
    };

    function showLevelFinish(level) {
        HUDController.setNextLevelAvailable(false);
        const snapshot = ScoreSystem.getSnapshot();
        const stats = { apples: snapshot.apples, pears: snapshot.pears, stars: snapshot.stars };
        const nextLevel = LevelData.getByIndex(level.index + 1);
        const common = { dom: DOM, input: Input, announcer: Announcer, sceneManager: SceneManager };

        if (nextLevel) {
            SceneManager.push(new LevelCompleteScene({
                ...common,
                level,
                nextLevel,
                stats,
                onContinue: (next) => {
                    addLevelToCampaign();
                    startLevel(next);
                },
                onStay: () => stayOnLevel(level)
            }));
            return;
        }

        // Останній рівень — фінальний екран із сумою за всю гру разом із поточним рівнем.
        SceneManager.push(new WinScene({
            ...common,
            bootGame,
            stats: {
                apples: campaignTotals.apples + stats.apples,
                pears: campaignTotals.pears + stats.pears,
                stars: campaignTotals.stars + stats.stars
            },
            onStay: () => stayOnLevel(level)
        }));
    }

    EventBus.on('level:completed', (result) => {
        showLevelFinish(result.level ?? LevelData.level1);
    });

    // Лічильники першого рівня мають бути правильними ще до старту гри,
    // бо HUD видно вже під час інтро.
    const firstLevel = LevelData.getByIndex(1);
    const firstLevelConfig = createLevelConfig(firstLevel);
    HUDController.setLevel({
        index: firstLevel.index,
        total: LevelData.count,
        name: t(firstLevel.nameKey)
    });
    ScoreSystem.init({
        eventBus: EventBus,
        dom: DOM,
        totalApples: firstLevelConfig.appleCount,
        totalPears: firstLevelConfig.pearCount,
        totalStars: firstLevel.npcs.length,
        level: firstLevel
    });

    SceneManager.push(new IntroScene({
        dom: DOM,
        input: Input,
        announcer: Announcer,
        sceneManager: SceneManager,
        createGameScene: () => createGameScene(firstLevel),
        onStart: () => {
            MusicController.start();
            // Show the objective hint for 2 s, then collapse the HUD out of the way
            HUDController.expandTemporarily(2000);
        }
    }));

    return {
        dom: DOM,
        input: Input,
        announcer: Announcer,
        eventBus: EventBus,
        sceneManager: SceneManager,
        scoreSystem: ScoreSystem,
        hudController: HUDController,
        fontModeController: FontModeController,
        themeModeController: ThemeModeController,
        startLevel
    };
}
