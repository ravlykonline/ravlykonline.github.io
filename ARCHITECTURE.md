# ARCHITECTURE.md

Документ фіксує поточну архітектуру проєкту РАВЛИК, межі підтримки та напрям безпечного розвитку. Він має бути практичним джерелом істини для розробника або агента, який змінює код, а не архівом уже закритих проблем.

## 1. Поточний стан проєкту

РАВЛИК — статичний браузерний освітній застосунок для навчання дітей програмуванню українською мовою. Поточна реалізація використовує:

- HTML-сторінки без серверного рендерингу;
- CSS-файли без build-кроку;
- JavaScript ES Modules;
- Canvas 2D для малювання;
- власний lexer/parser/interpreter для мови РАВЛИК;
- PWA Service Worker;
- URL hash для поширення коду;
- Cloudflare Web Analytics через beacon-скрипт на публічних HTML-сторінках.

## 2. Інвентаризація репозиторію

Структура репозиторію:

- 10 публічних HTML-сторінок: `index.html`, `manual.html`, `lessons.html`, `quiz.html`, `resources.html`, `teacher_guidelines.html`, `advice_for_parents.html`, `about.html`, `zen.html`, `privacy.html`; окремо є `404.html`
- JavaScript entrypoints у `js/` та core/UI modules у `js/modules/`
- CSS-файли у `css/`
- `tests/` — unit і integration тести (Node.js)
- `tests/e2e/` — Playwright E2E тести
- `package.json`, `package-lock.json`, `playwright.config.js` — тестове середовище
- `scripts/` — допоміжні скрипти (`sync-release-version.mjs`, `sync-precache-manifest.mjs`, `sync-html-partials.mjs`, `build-pages-artifact.mjs`, `check-docs.mjs`)
- `.github/workflows/ci.yml` — CI pipeline (Node.js 24, Chromium/Firefox/WebKit)
- PWA-файли: `sw.js`, `site.webmanifest`, іконки
- Навчальні зображення та `resources/Pre_CodingActivity_Ravlyk_UA.pdf`
- Документація: `README.md`, `TECHNICAL_GUIDE.md`, `DESIGN_GUIDE.md`, `ARCHITECTURE.md`, `LANGUAGE_SPEC.md`, `SECURITY.md`, `TESTING.md`, `CONTRIBUTING.md`, `RELEASE_CHECKLIST.md`, `ACCESSIBILITY_CHECKLIST.md`, `BRAND_POLICY.md`, `LICENSE`, `LICENSE-CONTENT.md`
- Окремі незалежні публічні підпроєкти: `artist/`, `game/`, `go/` — мають власну інфраструктуру і не є частиною основного редактора РАВЛИКА
- `old/` — публічний музей попередньої версії; backup-копії з нього не деплояться
- Cloudflare Pages отримує тільки allowlist-артефакт зі `scripts/build-pages-artifact.mjs`; tests, logs, документація розробника й експерименти не публікуються

## 3. Межі основного редактора й deployment

Кореневі HTML/CSS/JS-файли та кореневий `sw.js` утворюють основний редактор РАВЛИК. Незалежні підпроєкти в `artist/`, `game/` і `go/` мають власні runtime та локальні документи; зміни їхньої логіки не слід змішувати зі змінами parser/runtime основного редактора.

`blocks/` — публічний редактор блоків. Опис його роботи є в розділі [РАВЛИК Блоки](manual.html#blocks) посібника. Генератор `blocks/js/core/codegen.js` перетворює блоки на код РАВЛИКА, який виконує спільний `RavlykInterpreter` з `js/modules/`. Кольори й межі полів беруться з `constants.js`.

- Команди описано в `blocks/js/data/blocks.js`. Наприклад, «надати» генерує присвоєння `x = n`, а «змінити на» генерує `x = x + n`. Тест `tests/blocksCodegen.test.js` перевіряє покриття команд мови й перелік відкладених слів. Вкладені списки команд («якщо» й «інакше») описує `lists`, а обходить `childLists` з `blocks/js/core/program.js`.
- Значення в гніздах утворюють дерево виразів. Числові гнізда приймають числа, змінні, арифметичні дії, `випадково(від, до)` та `кут`. Логічні гнізда приймають порівняння, `край` і заперечення `не` з вкладеною умовою. Порожнє гніздо умови потребує заповнення перед запуском. У `blocks/js/ui/valueEditor.js` вибір у меню та перетягування з палітри змінюють значення за шляхом у дереві. Модуль `blocks/js/core/values.js` розставляє дужки за пріоритетами парсера.
- Модуль `blocks/js/core/variables.js` використовує правила імен із `js/modules/` і розрізняє доступні для вибору імена та імена для автоматичної підстановки. Наприклад, змінна, створена лише в одній гілці, після розгалуження може не мати значення.
- Перед перейменуванням редактор перевіряє також ланцюжки викликів. Присвоєння у викликаній функції може змінити зовнішню змінну, а параметр проміжної функції може її затінити. За неоднозначності редактор залишає програму без змін.
- У режимі «Крок» `blocks/js/ui/stage.js` отримує значення змінних, загальну кількість перевірок за крок і до трьох останніх результатів зі спільного AST runtime. Він передає вже обчислені операнди, щоб для відображення не доводилося повторно обчислювати вирази з випадковими числами.
- Перед записом зміни в історію `programLimitError` перевіряє глибину дерева й ліміти згенерованого коду. Відхилене редагування зберігає попередню програму та можливість повторити скасовану дію.
- Програма живе в пам'яті сторінки. Меню «Файли» зберігає й відкриває модель блоків у JSON із номером версії (`blocks/js/core/programFile.js`). Вхідні дані проходять перевірки лімітів і нормалізацію через `createBlock`. Новий вид блока, поля чи значення потребує підвищення `FILE_VERSION`.

Production публікується лише через allowlist-артефакт `.pages-artifact/`. Кореневий release token і precache manifest є build-time контрактами основного сайту, а не універсальним механізмом версіонування незалежних підпроєктів.

## 4. Основний потік виконання

```text
source code
  -> tokenizer з line/column metadata
  -> parser з limits блоків і виразів
  -> semantic validator з symbol table та AST budget
  -> createAstRuntime
  -> rAF animation path або game tick
  -> Canvas/UI renderer
```

UI проводить звичайний запуск і GIF-запис через спільний `executionController.executeSession`: перевіряє довжину коду до parsing, не очищує попередній малюнок до успішної валідації, однаково керує timeout/cancel/controls/cleanup і показує користувачеві лише дружні `RavlykError`-сумісні повідомлення.

## 5. Поточна карта модулів

### 5.1. Сторінки

- `index.html` — основний редактор.
- `manual.html` — посібник.
- `lessons.html` — уроки.
- `quiz.html` — тести/вікторини.
- `resources.html` — матеріали.
- `teacher_guidelines.html` — методичні поради.
- `advice_for_parents.html` — поради для батьків.
- `about.html` — про проєкт.
- `zen.html` — спрощений/дзен-режим.
- `privacy.html` — політика приватності й пояснення локальної обробки даних.
- `404.html` — сторінка для невідомих маршрутів статичного хостингу.

### 5.2. Основні JS entrypoints

- `js/main.js` — запуск редактора.
- `js/manualPage.js` — запуск логіки посібника.
- `js/lessonsPage.js` — запуск уроків.
- `js/quizPage.js` — запуск тестів.
- `js/accessibility.js` — глобальні налаштування доступності.
- Cloudflare Web Analytics — прямий beacon-скрипт у публічних HTML-сторінках; локального analytics bootstrap-модуля більше немає.
- `js/registerServiceWorker.js` — реєстрація Service Worker.

### 5.3. Ядро мови

- `js/modules/parserTokenizer.js` — токенізація коду, підтримка коментарів через `//` і legacy-варіант `#`, рядків у лапках, операторів, дужок.
- `js/modules/ravlykParser.js` — головний клас парсера.
- `js/modules/parserExpressions.js` — числові вирази, унарні оператори, `+`, `-`, `*`, `/`, `%`, builtin-функції та ліміт рекурсивної вкладеності виразів.
- `js/modules/parserBlocksConditions.js` — блоки в дужках, умови, пошук закриваючих дужок.
- `js/modules/parserMotionStatements.js` — рух, повороти, перехід.
- `js/modules/parserStateStatements.js` — колір, фон, товщина, олівець, змінні, виклики функцій.
- `js/modules/parserControlStatements.js` — `повторити`, `поки`, `стоп`, `якщо`, `інакше`, `грати`.
- `js/modules/parserCreateStatement.js` — створення змінних і функцій.
- `js/modules/parserStatementDispatcher.js` — маршрутизація команд.

### 5.4. Runtime / Interpreter

- `js/modules/ravlykInterpreter.js` — головний клас інтерпретатора.
- `js/modules/ravlykInterpreterRuntime.js` — збірка runtime-процесів.
- `js/modules/interpreterAstRuntime.js` — спільний frame-based AST runtime для обох шляхів виконання. Один env-об'єкт на всі кадри — зміни змінних у `якщо`-блоках видимі наступним командам. Параметри `maxAstSteps` / `maxCommandQueueLength` захищають від зависання.
- `js/modules/interpreterAstAnimationRuntime.js` — rAF-driven анімаційний цикл для звичайного режиму; тягне примітиви з `createAstRuntime.step()` по одному за кадр; бюджет `maxAstSteps = MAX_COMMAND_QUEUE_LENGTH` обмежує control-flow-only цикли.
- `js/modules/interpreterGameAstRunner.js` — ігровий режим (`грати`): init-фаза + тік через `createAstRuntime`.
- `js/modules/interpreterPrimitiveStatements.js` — виконання базових AST-команд в immediate-режимі та перетворення одного примітива на анімаційну команду.
- `js/modules/interpreterCommandExecutor.js` — виконання однієї анімаційної команди; MOVE/TURN/GOTO зберігають вираз і обчислюють його ліниво.
- `js/modules/gifCapture.js` — bounded захоплення RGBA-кадрів; `gifEncodingController.js` передає їх у module Worker `gifEncoderWorker.js`, де працює encoder.
- `js/modules/interpreterConditions.js` — перевірка умов.
- `js/modules/interpreterAstEval.js` — обчислення числових AST-виразів.
- `js/modules/environment.js` — середовище змінних.

### 5.5. UI / редактор

- `js/modules/executionController.js` — спільний lifecycle звичайного запуску та GIF-сесії.
- `js/modules/editorInputController.js` — робота з textarea редактора.
- `js/modules/editorUi.js` — UI редактора.
- `js/modules/fileActionsController.js` — збереження зображення, коду, share-link, завантаження коду з URL hash та локальне відкриття TXT з перевіркою розміру/UTF-8 і підтвердженням заміни.
- `js/modules/ui.js`, `uiMessages.js`, `uiModals.js` — повідомлення та модальні елементи.
- `js/modules/modalController.js` — модальні вікна.
- `js/modules/workspaceTabs.js` — вкладки робочої області.
- `js/modules/gridOverlay.js` — сітка на полотні.
- `js/modules/canvasStateController.js` — текстовий навчальний стан полотна й журнал максимум 50 завершених примітивів; журнал не зберігається між сесіями. Стан живе в модальному вікні з тулбара, щоб не забирати місце в полотна й не змінювати вже намальоване.

## 6. Що в архітектурі зроблено добре

1. **Немає серверної залежності.** Для навчального інструмента це знижує складність, ризики витоку даних і вартість підтримки.
2. **Використано ES Modules.** Код уже частково розділений на відповідальності.
3. **Немає `eval()` / `new Function()`.** Це дуже важливо для безпеки користувацького коду.
4. **Є власний AST-парсер.** Це правильніше, ніж виконувати код через JS.
5. **Є дружні повідомлення про помилки.** У `constants.js` уже закладено багато хороших текстів для дітей.
6. **Є PWA-режим.** Для школи офлайн-доступ може бути корисним.
7. **Є accessibility-модулі.** Це сильна сторона проєкту.

## 7. Закриті архітектурні рішення та операційні межі

Нижче зафіксовано поточні рішення, які вже реалізовані й захищені тестами. Це не список відкритого backlog.

### 7.1. Animation path і lazy execution ✓ ЗАВЕРШЕНО

Animation path повністю переведено на lazy AST execution через `interpreterAstAnimationRuntime.js`. Більше не будується плоска command queue.

Новий шлях:

```text
AST -> interpreterAstAnimationRuntime.js -> createAstRuntime (step-by-step) -> rAF loop
```

Старі `parseTokens()` / `astToLegacyQueue()` compatibility API та модулі `interpreterAstQueueAdapter.js` і `interpreterQueueRuntime.js` видалено після міграції тестів на `createAstRuntime`.

**Виправлений семантичний баг зі змінними:**

```ravlyk
створити x = 1
якщо 1 = 1 (
  x = 5
)
вперед x
```

Раніше: Равлик рухався на **1** крок — значення `x` заморожувалось на момент побудови черги.  
Тепер: Равлик рухається на **5** кроків. `createAstRuntime` використовує один спільний env-об'єкт для всіх кадрів (без клонування).

**Budget захист:** `maxAstSteps: MAX_COMMAND_QUEUE_LENGTH` передається в `createAstRuntime` для animation path, тому control-flow-only програми (наприклад, 500×500 вкладених циклів) зупиняються з `COMMAND_QUEUE_OVERFLOW` замість зависання.

**Runtime boundary tests:** `tests/runtimeBoundary.test.js` перевіряє в CI, що flat-queue модулі відсутні, а `executeCommands` передає звичайні програми в AST animation path.

### 7.2. Розгортання циклів у чергу ✓ ЗАВЕРШЕНО

Усунено. Animation path більше не розгортає `RepeatStmt` у плоский масив команд. Виконання відбувається ліниво через `createAstRuntime.step()` — один AST-крок за кадр.

### 7.3. Semantic analyzer ✓ ЗАВЕРШЕНО

Редактор підтримує «Крок» через необов'язковий `stepControl` у спільному анімаційному циклі. Дозвіл на одну команду витрачається до її виконання; наступний примітив не отримується, доки користувач не натисне «Крок» або «Виконати все». `isDone()` перевіряє вичерпані frames без обчислення умов. Цикли та функції не розгортаються повторно. Step-сесія використовує той самий execution controller; GIF і game paths не отримують `stepControl`. Підсвічування бере рядок зі span AST, а не з індексу виконаної команди.

У `js/modules/semanticValidator.js` є semantic validation після парсингу. Він перевіряє:

- reserved names для функцій, змінних і параметрів;
- дублікати функцій;
- дублікати параметрів;
- конфлікти змінна/функція;
- порожні функції;
- невідомі виклики функцій;
- точну кількість аргументів функцій;
- top-level правила `грати`;
- AST node budget (`MAX_AST_NODES = 5000`).

Validator підключено в `RavlykParser.parseCodeToAst`, тож AST проходить перевірку до runtime.

UI спочатку викликає `prepareProgram()` і лише після успішного parsing/semantic validation очищує полотно та передає готовий AST у `executeProgram()`. Помилка runtime не скидає інтерпретатор, тому частковий малюнок і позиція Равлика залишаються доступними для налагодження до наступного запуску або явного очищення.

### 7.4. Service Worker ✓ ЗАВЕРШЕНО

`sw.js` переписано:

- Реєструється тільки для production host (`js/registerServiceWorker.js` перевіряє `location.hostname`).
- Runtime cache фільтрується через `CACHEABLE_EXTENSIONS` allowlist (розширення файлів).
- `cache.put` обгорнуто в `try/catch`.
- Bounded cleanup: при перевищенні `MAX_RUNTIME_CACHE_ENTRIES` старі записи видаляються.
- `CACHEABLE_EXTENSIONS`, `CRITICAL_PRECACHE_URLS` і `OPTIONAL_PRECACHE_URLS` генеруються з кореневого розділу `PAGES_PUBLICATION_MANIFEST` через `scripts/sync-precache-manifest.mjs`. Critical HTML/JS/CSS мають повністю закешуватися до `skipWaiting`; optional media misses не блокують install. Версійні URL замінюють відповідну неверсійну cache-копію; великі файли на кшталт PDF не входять до install-time кешу.
- Activation видаляє лише старі власні кеші `ravlyk-app-*`/`ravlyk-runtime-*`. Lookup відкриває тільки поточні кеші; navigation дозволяє runtime-first pathname fallback, а статичні ресурси — лише точний ключ.
- Канонічна release/cache version зберігається в `release-version.json`; `scripts/sync-release-version.mjs` генерує її копії в HTML/JS/SW, а `tests/releaseVersion.test.js` і `tests/serviceWorker.test.js` перевіряють синхронність.

### 7.5. Release version має одне build-time джерело істини

`release-version.json` є канонічним build-time джерелом release/cache token. Статичний runtime потребує згенерованих копій у HTML/JS/SW entrypoints; їх створює `scripts/sync-release-version.mjs`, а `tests/releaseVersion.test.js` перевіряє відповідність канонічному значенню.

#### Поточне правило

- для поточного значення запускати `npm run release:sync-version`;
- нове значення задавати через `npm run release:sync-version -- YYYY-MM-DD-N`; скрипт оновить і `release-version.json`, і згенеровані копії;
- не редагувати версію вручну в одному файлі;
- після зміни deployment manifest або публічних статичних файлів запускати `npm run precache:sync` (release-скрипт також викликає його автоматично);
- перед релізом запускати `npm run check`.

Це прибирає ручне джерело дублювання без додавання runtime-запиту або build framework до статичного сайту.

### 7.6. Межі GIF export

GIF-запис використовує спільний execution lifecycle, але не підтримує нескінченний game mode. Захоплення фіксує розмір на старті, масштабує найдовшу сторону до максимум 240 px, пише 5 кадрів на секунду (до 20 с) і обмежене 120 кадрами та 24 MiB сирих RGBA-буферів. Кадр 240×240 займає 230400 bytes, тому 20 с запису вміщуються в byte budget. Це бюджет retained frame buffers, а не гарантія повного heap процесу. Кодування відбувається лише у Worker; cancel/error/timeout завершують сесію й звільняють буфери.

### 7.7. Свіжість неверсійних ES-модулів

Release token версіонує лише точки входу (`main.js?v=TOKEN`). Граф `js/modules/*.js` імпортується голими URL, які між релізами не змінюються, тому свіжу точку входу можна поєднати зі старим модулем і дістати `does not provide an export named ...`, що валить увесь граф і лишає сторінку без обробників.

Гарантія свіжості — precache Service Worker через `new Request(url, { cache: 'reload' })`: він обходить HTTP-кеш браузера, тому в кеш потрапляють байти поточного релізу.

Заголовками це не вирішується: вимірювання 2026-09-08 показало, що Cloudflare Pages не застосовує `Cache-Control` із `_headers` для цих ресурсів, а підставляє власний `max-age`. Не додавати туди правил кешування: вони виглядають як захист, але ним не є.

### 7.8. Shared HTML partials

Панель доступності, footer і повторювані навігаційні блоки синхронізуються через `scripts/sync-html-partials.mjs`.

#### Поточне правило

- `npm run html:sync-partials` оновлює HTML.
- `npm run html:check-partials` перевіряє синхронність без запису файлів.
- CI запускає `html:check-partials`.

Не додавати нові копії shared HTML вручну без маркерів partial sync.

## 8. Необов’язковий напрям структурування

Наведена нижче структура є орієнтиром на випадок, якщо реальні зміни вимагатимуть подальшого поділу модулів. Вона не є активним планом міграції або підставою для масового переміщення файлів. Поточну структуру слід залишати, доки конкретний баг чи вимірюване дублювання не виправдовує локальний рефакторинг.

Можливий довгостроковий варіант:

```text
src/
  core/
    lexer/
      tokenizer.js
    parser/
      parser.js
      expressions.js
      statements.js
    semantic/
      validateProgram.js
      symbols.js
      builtins.js
    runtime/
      astRuntime.js
      runtimeFrames.js
      operationBudget.js
      drawingCommands.js
      gameRuntime.js
    errors/
      RavlykError.js
      messages.js
  editor/
    editorController.js
    canvasController.js
    executionController.js
    fileActionsController.js
  components/
    accessibilityPanel.js
    modal.js
    toast.js
    footer.js
  pages/
    index.js
    manual.js
    lessons.js
    quiz.js
  content/
    lessons/
    manual/
    quiz/
  pwa/
    sw.js
    registerServiceWorker.js
  config/
    version.js
    analytics.js
public/
  assets/
  icons/
  images/
tests/
  unit/
  integration/
  e2e/
```

Якщо не вводити build-step зараз, можна залишити поточну структуру, але логічно рухатися до такого поділу відповідальностей.

## 9. Архітектурні правила для подальших змін

1. **Ядро мови не має залежати від DOM.** Parser, semantic validator і runtime мають тестуватися без браузера.
2. **UI не має знати внутрішню структуру парсера.** UI запускає `runProgram(code, options)` і отримує події/операції.
3. **AST — єдине джерело істини.** Не дублювати логіку в queue runtime і game runtime.
4. **Жодного `eval`, `new Function`, dynamic import із користувацького коду.**
5. **Кожна нова команда мови додається в 5 місцях:** spec, parser, semantic tests, runtime tests, manual.
6. **Кожна зміна Service Worker супроводжується зміною версії кешу і тестом оновлення.**
7. **Кожен баг runtime має отримати regression test.**

## 10. Завершені етапи стабілізації

Цей розділ стисло фіксує виконані етапи, щоб не повертати вже видалені runtime-шляхи. Він не є активним backlog або дозволом на новий масовий рефакторинг.

### Етап 1. Стабілізація репозиторію ✓

- ✓ README оновлено
- ✓ `package.json`, `package-lock.json`, `playwright.config.js` додано в корінь
- ✓ GitHub Actions (`ci.yml`) налаштовано на корінь, Node.js 24
- ✓ `tests/` розгорнуто з повним набором unit та E2E тестів
- ✓ `.editorconfig`, `.gitattributes`, `.gitignore` додано
- ✓ CSP додано до всіх кореневих HTML-сторінок

### Етап 2. Обмеження виконання ✓ (основне завершено)

- ✓ Додано `MAX_AST_NODES = 5000` — перевіряється у `semanticValidator.js`.
- ✓ Додано `MAX_PARSE_DEPTH = 20` — перевіряється в `ravlykParser.js` через `_parseDepth` лічильник.
- ✓ Додано `MAX_EXPRESSION_DEPTH = 100` — `parserExpressions.js` обмежує вкладені дужки, унарні знаки й числові builtin-виклики дружньою помилкою до переповнення call stack.
- ✓ `MAX_COMMAND_QUEUE_LENGTH = 50000` — задає загальний budget AST runtime: обмежує кількість виданих примітивів і через `maxAstSteps` зупиняє надмірний control flow.
- ✓ Лічильник `astStepCount` в `interpreterAstRuntime.js` (параметр `maxAstSteps`) рахує кожен AST-крок включно з присвоєннями та control-flow — використовується для game tick budget.
- ✓ `EXECUTION_TIMEOUT_MS = 180s` — time-based fallback.
- ✓ `MAX_GAME_TICK_OPERATIONS = 500` — передається у `createAstRuntime` через `maxAstSteps`; `astStepCount` рахує кожен AST-крок і кидає `GAME_TICK_OVERFLOW` при перевищенні.
- ✓ `maxAstSteps: MAX_COMMAND_QUEUE_LENGTH` передається в `createAstRuntime` для animation path — захист від control-flow-only програм без примітивних команд.

### Етап 3. Semantic validation ✓ ЗАВЕРШЕНО

- ✓ Додано symbol table.
- ✓ Заборонено reserved names для змінних, функцій і параметрів.
- ✓ Заборонено дублікати функцій і параметрів.
- ✓ Перевіряється кількість аргументів.
- ✓ Перевіряються top-level правила `грати`.
- ✓ Додано AST node budget.
- ✓ Додано parse/nesting depth budget.

### Етап 4. Єдиний AST runtime ✓ ЗАВЕРШЕНО

- ✓ Створено `interpreterAstRuntime.js` — frame-based runtime зі спільним env.
- ✓ Ігровий режим (`interpreterGameAstRunner.js`) переписано на `createAstRuntime`.
- ✓ Виправлено семантичний баг зі змінними в `якщо`-блоках (§7.1).
- ✓ Animation path переведено на lazy execution через `interpreterAstAnimationRuntime.js` (§7.1, §7.2).
- ✓ Legacy flat-queue тести мігровано на `createAstRuntime`; compatibility API та модулі видалено.
- ✓ Runtime boundary перевіряється в CI: `tests/runtimeBoundary.test.js`.

### Етап 5. Компоненти й PWA ✓ ЗАВЕРШЕНО

- ✓ Уніфікована accessibility panel і HTML/navigation partials через `scripts/sync-html-partials.mjs`.
- ✓ Service Worker переписано: production-only registration, allowlist runtime cache, bounded cleanup, `try/catch` для `cache.put` (§7.4).
- ✓ `release-version.json` є канонічним build-time джерелом release/cache version; скрипт генерує статичні копії, тести перевіряють синхронність.

## 11. Критерії готовності архітектури

Архітектуру можна вважати стабільною, коли:

- CI запускається на кожен PR і перевіряє актуальний код;
- усі тести проходять локально і в GitHub Actions;
- немає двох різних семантик виконання мови;
- шкідливі вкладені цикли не зависають;
- нові релізи не змішуються зі старими через Service Worker;
- документація відповідає реальному стану коду;
- кожна команда мови описана в `LANGUAGE_SPEC.md` і покрита тестами.
