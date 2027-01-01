// js/modules/constants.js
import { stripQuotes, suggestColor } from './wordHints.js';

export const COLOR_REGISTRY = [
    { name: "білий", hex: "#FFFFFF", group: "Ахроматичні", core: true, aliases: ["white"] },
    { name: "світло-сірий", hex: "#D0D3DC", group: "Ахроматичні", core: false, aliases: ["light-gray", "light-grey"] },
    { name: "сірий", hex: "#8A8F9E", group: "Ахроматичні", core: false, aliases: ["gray", "grey"] },
    { name: "темно-сірий", hex: "#4A4E5C", group: "Ахроматичні", core: false, aliases: ["dark-gray", "dark-grey"] },
    { name: "чорний", hex: "#1A1A1A", group: "Ахроматичні", core: true, aliases: ["black"] },

    { name: "рожевий", hex: "#FF82AC", group: "Червоні", core: true, aliases: ["pink"] },
    { name: "кораловий", hex: "#FF6B5B", group: "Червоні", core: false, aliases: ["coral"] },
    { name: "червоний", hex: "#E8302A", group: "Червоні", core: true, aliases: ["red"] },
    { name: "малиновий", hex: "#C0183A", group: "Червоні", core: false, aliases: ["crimson"] },
    { name: "бордовий", hex: "#7A1030", group: "Червоні", core: false, aliases: ["burgundy", "maroon"] },
    { name: "вишневий", hex: "#5C0E28", group: "Червоні", core: false, aliases: ["cherry"] },

    { name: "персиковий", hex: "#FFBD9B", group: "Помаранчеві", core: false, aliases: ["peach"] },
    { name: "жовтогарячий", hex: "#FF8C00", group: "Помаранчеві", core: true, aliases: ["помаранчевий", "оранжевий", "orange"] },
    { name: "теракотовий", hex: "#C45830", group: "Помаранчеві", core: false, aliases: ["terracotta"] },

    { name: "кремовий", hex: "#FFF8DC", group: "Жовті", core: false, aliases: ["cream"] },
    { name: "лимонний", hex: "#FFF44F", group: "Жовті", core: false, aliases: ["lemon"] },
    { name: "жовтий", hex: "#FFD600", group: "Жовті", core: true, aliases: ["yellow"] },
    { name: "золотий", hex: "#D4AF37", group: "Жовті", core: false, aliases: ["gold", "golden"] },
    { name: "гірчичний", hex: "#C8900A", group: "Жовті", core: false, aliases: ["mustard"] },

    { name: "салатовий", hex: "#A8E063", group: "Зелені", core: false, aliases: ["lime"] },
    { name: "зелений", hex: "#2ECC40", group: "Зелені", core: true, aliases: ["green"] },
    { name: "смарагдовий", hex: "#00A878", group: "Зелені", core: false, aliases: ["emerald"] },
    { name: "темно-зелений", hex: "#1A7A3C", group: "Зелені", core: false, aliases: ["dark-green"] },
    { name: "оливковий", hex: "#6B7C3A", group: "Зелені", core: false, aliases: ["olive"] },
    { name: "хакі", hex: "#8B8B4E", group: "Зелені", core: false, aliases: ["khaki"] },

    { name: "блакитний", hex: "#87CEEB", group: "Блакитні та сині", core: false, aliases: ["голубий", "sky-blue", "light-blue"] },
    { name: "небесний", hex: "#4FC3F7", group: "Блакитні та сині", core: false, aliases: ["azure", "sky"] },
    { name: "синій", hex: "#1A56DB", group: "Блакитні та сині", core: true, aliases: ["blue"] },
    { name: "темно-синій", hex: "#0A2472", group: "Блакитні та сині", core: false, aliases: ["dark-blue", "navy"] },
    { name: "індиго", hex: "#3F0080", group: "Блакитні та сині", core: false, aliases: ["indigo"] },
    { name: "морський", hex: "#006994", group: "Блакитні та сині", core: false, aliases: ["sea-blue", "teal-blue"] },

    { name: "бузковий", hex: "#DDA0DD", group: "Фіолетові", core: false, aliases: ["lavender"] },
    { name: "ліловий", hex: "#B57BDC", group: "Фіолетові", core: false, aliases: ["lilac"] },
    { name: "фіолетовий", hex: "#7B2FBE", group: "Фіолетові", core: true, aliases: ["purple", "violet"] },
    { name: "пурпуровий", hex: "#9B0060", group: "Фіолетові", core: false, aliases: ["magenta"] },
    { name: "сливовий", hex: "#5C0F5C", group: "Фіолетові", core: false, aliases: ["plum"] },

    { name: "бежевий", hex: "#F5DEB3", group: "Коричневі та земляні", core: false, aliases: ["beige", "кремово-бежевий"] },
    { name: "пісочний", hex: "#D4A855", group: "Коричневі та земляні", core: false, aliases: ["sand", "sandy"] },
    { name: "коричневий", hex: "#8B4513", group: "Коричневі та земляні", core: true, aliases: ["brown"] },
    { name: "шоколадний", hex: "#5C2C0A", group: "Коричневі та земляні", core: false, aliases: ["chocolate"] },
    { name: "каштановий", hex: "#954535", group: "Коричневі та земляні", core: false, aliases: ["chestnut"] },

    { name: "веселка", hex: "RAINBOW", group: "Спеціальні", core: true, aliases: ["rainbow"] },
];

function buildColorMap(registry) {
    const colorMap = {};
    for (const entry of registry) {
        colorMap[entry.name.toLowerCase()] = entry.hex;
        for (const alias of entry.aliases || []) {
            colorMap[String(alias).toLowerCase()] = entry.hex;
        }
    }
    return colorMap;
}

function buildUkrainianColorNames(registry) {
    const namesByHex = {};
    for (const entry of registry) {
        if (entry.hex === "RAINBOW") continue;
        if (!namesByHex[entry.hex]) {
            namesByHex[entry.hex] = entry.name;
        }
    }
    return namesByHex;
}

export const COLOR_MAP = buildColorMap(COLOR_REGISTRY);

export const UKRAINIAN_COLOR_NAMES = buildUkrainianColorNames(COLOR_REGISTRY);

export const CORE_COLOR_NAMES = COLOR_REGISTRY
    .filter((entry) => entry.core)
    .map((entry) => entry.name);

export const DEFAULT_PEN_COLOR = "#000000";
export const DEFAULT_CANVAS_BACKGROUND = "#FFFFFF";
export const DEFAULT_PEN_SIZE = 1;
export const MIN_PEN_SIZE = 1;
export const MAX_PEN_SIZE = 50;
export const MIN_WAIT_SECONDS = 0;
export const MAX_WAIT_SECONDS = 60;
export const RAVLYK_INITIAL_ANGLE = -90; // Upwards

export const MAX_RECURSION_DEPTH = 20;
export const MAX_PARSE_DEPTH = 20; // max nesting level of blocks during parsing
export const MAX_EXPRESSION_DEPTH = 100; // max nested parentheses, unary operators, and builtin calls
export const MAX_REPEATS_IN_LOOP = 500;
export const MAX_CANVAS_SIZE_PX = 3000; // Не використовується активно в поточній логіці
export const EXECUTION_TIMEOUT_MS = 180000; // 180 секунд, як зазначено в документації
export const MAX_CODE_LENGTH_CHARS = 10000;
export const MAX_AST_NODES = 5000;
export const MAX_COMMAND_QUEUE_LENGTH = 50000;
export const MAX_GAME_TICK_OPERATIONS = 500; // max AST steps executed per single game tick
export const RANDOM_SAFE_MARGIN_PX = 100;
export const RANDOM_MIN_DISTANCE_PX = 20;
export const CANVAS_BOUNDARY_PADDING = 5; // Зменшено, бо равлик тепер не виходить за межі

export const DEFAULT_ANIMATION_FRAME_DURATION_MS = 16; // Приблизно 60 FPS
export const DEFAULT_MOVE_PIXELS_PER_SECOND = 200; // Швидкість руху
export const DEFAULT_TURN_DEGREES_PER_SECOND = 360; // Швидкість повороту
// Grid/canvas alignment calibration.
// Small fixed offsets keep axes/labels aligned with the actual drawing origin
// on zoom levels and DPR combinations that introduce half-pixel layout shifts.
export const GRID_ALIGN_OFFSET_X = -3;
export const GRID_ALIGN_OFFSET_Y = -3;

function describeUnknownColor(colorName) {
    const name = stripQuotes(colorName);
    if (name !== colorName && Object.hasOwn(COLOR_MAP, name.toLowerCase())) {
        return 'Може, "' + name + '"? Лапки не потрібні.';
    }
    const suggestion = suggestColor(name, Object.keys(COLOR_MAP));
    return 'Я не знаю кольору "' + name + '". '
        + (suggestion ? 'Може, "' + suggestion + '"?' : 'Подивись назви кольорів у палітрі.');
}

export const ERROR_MESSAGES = {
    EXECUTION_IN_PROGRESS: 'Зачекай трішки: попередній запуск ще триває.',
    UNEXPECTED_EXECUTION_ERROR: 'Не вдалося виконати програму. Спробуй запустити її ще раз.',
    GIF_GAME_UNSUPPORTED: 'Запис GIF поки доступний для малювання. Для гри збережи код або малюнок.',
    GIF_CAPTURE_LIMIT_SAVED: 'Збережено початок анімації: досягнуто ліміту запису.',
    GIF_CREATE_ERROR: 'Не вдалося створити GIF. Спробуй ще раз.',
    NO_DISTANCE: (command) => 'Після команди "' + command + '" треба вказати число кроків.',
    INVALID_DISTANCE: (command, value) => 'Після "' + command + '" має бути число, а не "' + value + '".',
    NO_ANGLE: (command) => 'Після команди "' + command + '" треба вказати кут у градусах.',
    INVALID_ANGLE: (command, value) => 'Для "' + command + '" потрібне число, а не "' + value + '".',
    NO_COLOR_NAME: (command) => 'Після команди "' + command + '" треба написати назву кольору.',
    NO_THICKNESS_VALUE: () => 'Після команди "товщина" треба вказати ціле число від ' + MIN_PEN_SIZE + ' до ' + MAX_PEN_SIZE + '.',
    INVALID_THICKNESS_VALUE: () => 'Для команди "товщина" потрібне ціле число від ' + MIN_PEN_SIZE + ' до ' + MAX_PEN_SIZE + '.',
    THICKNESS_OUT_OF_RANGE: () => 'Товщина лінії має бути від ' + MIN_PEN_SIZE + ' до ' + MAX_PEN_SIZE + '.',
    NO_POSITION_X: (command) => 'Після команди "' + command + '" не вистачає X-координати.',
    NO_POSITION_Y: (command) => 'Після команди "' + command + '" не вистачає Y-координати.',
    INVALID_POSITION_X: (command, value) => 'X-координата для "' + command + '" має бути числом, а не "' + value + '".',
    INVALID_POSITION_Y: (command, value) => 'Y-координата для "' + command + '" має бути числом, а не "' + value + '".',
    NUMBER_EXPECTED: (after) => after ? 'Після "' + after + '" бракує числа. Допиши його.' : 'Тут бракує числа.',
    DIVISION_BY_ZERO: 'На нуль ділити не можна. Перевір обчислення.',
    NUMBER_NOT_FINITE: 'Вийшло занадто велике число. Зменш значення в обчисленні.',
    BACKGROUND_RAINBOW: 'Веселка — це колір лише для олівця. Для фону обери інший колір, наприклад блакитний.',
    BLOCK_EXPECT_OPEN_PAREN: (name) => 'У команді "' + name + '" перед командами потрібна дужка "(".',
    BLOCK_EXPECT_CLOSE_PAREN: (name) => 'У команді "' + name + '" бракує закриваючої дужки ")".',
    VARIABLE_DECLARED_IN_BOTH_BRANCHES: (name) => 'Змінну "' + name + '" створено і в "якщо", і в "інакше". Створи її один раз перед "якщо", а всередині лише змінюй: ' + name + ' = нове_значення.',
    UNCLOSED_STRING: 'У тексті не закриті лапки. Додай " наприкінці тексту.',
    UNKNOWN_COMMAND: (command, suggestion) => 'Я не знаю команди "' + command + '". ' + (suggestion
        ? 'Може, "' + suggestion + '"?'
        : 'Перевір написання за списком команд. Якщо це твоя функція — спочатку створи її.'),
    SPACE_EXPECTED: (fixed) => 'Постав пробіл: ' + fixed + '.',
    WRONG_ALPHABET: (word, letter, isLatin) => 'У слові "' + word + '" є ' + (isLatin ? 'англійська' : 'українська')
        + ' літера "' + letter + '". Перемкни розкладку й напиши слово ще раз.',
    EXTRA_SYMBOL: (symbol) => symbol === '(' || symbol === ')'
        ? 'Тут зайва дужка "' + symbol + '". Прибери її.'
        : 'Тут зайве "' + symbol + '". Прибери його або допиши перед ним команду.',
    DECIMAL_COMMA: (number) => 'Дробові числа пиши з крапкою: ' + number + '.',
    NUMBER_IN_DIGITS: (digits) => 'Напиши число цифрами: ' + digits + '.',
    NUMBER_MALFORMED: (text, digits) => 'Я не розумію число "' + text + '". Залиш лише цифри: ' + digits + '.',
    FUNCTION_CALL_NEEDS_PARENS: (call) => 'Щоб викликати функцію, потрібні дужки: ' + call + '.',
    VARIABLE_EXPECT_EQUALS: (name, value) => 'Пропущено знак "=". Напиши так: створити ' + name + ' = ' + value + '.',
    DOUBLE_EQUALS: (operator) => operator === '='
        ? 'Для порівняння потрібен лише один знак "=". Наприклад: якщо x = 5 ( ... ).'
        : 'Після "!=" зайвий знак "=". Наприклад: якщо x != 5 ( ... ).',
    CONDITION_EXPECT_COMPARISON: 'В умові бракує порівняння. Наприклад: якщо x > 10 ( ... ).',
    CONDITION_WITHOUT_PARENS: 'Порівняння пиши без дужок навколо нього. Наприклад: якщо x > 10 ( ... ).',
    EXPRESSION_EXPECT_CLOSE_PAREN: 'В обчисленні бракує закриваючої дужки ")".',
    KEY_NEEDS_QUOTES: (name) => 'Назву клавіші візьми в прямі лапки: клавіша "' + name + '".',
    UNKNOWN_KEY: (name) => 'Я не знаю клавіші "' + name + '". Напиши "вгору", "вниз", "ліво", "право", "пробіл" або одну літеру, наприклад "w".',
    GAME_WHILE_KEY: 'У грі замість "поки" пиши "якщо": якщо клавіша "вгору" ( ... ). Блок "грати" сам повторює перевірку.',
    UNKNOWN_COLOR: (colorName) => describeUnknownColor(String(colorName ?? '')),
    REPEAT_EXPECT_NUMBER: 'Після "повторити" треба вказати, скільки разів повторювати.',
    INVALID_REPEAT_COUNT: (value) => 'Кількість повторень "' + value + '" не підходить. Тут має бути ціле число.',
    REPEAT_EXPECT_OPEN_PAREN: 'Після числа в команді "повторити" потрібна дужка "(".',
    REPEAT_EXPECT_CLOSE_PAREN: 'У команді "повторити" бракує закриваючої дужки ")".',
    WHILE_EXPECT_OPEN_PAREN: 'Після умови в команді "поки" потрібна дужка "(". Наприклад: поки x < 10 ( ... ).',
    BREAK_OUTSIDE_LOOP: 'Команда "стоп" працює тільки всередині циклу "повторити" або "поки".',
    MATH_FUNCTION_EXPECT_OPEN_PAREN: (name) => 'Після "' + name + '" потрібні дужки. Наприклад: ' + name + (['випадково', 'random'].includes(String(name).toLowerCase()) ? '(10, 90).' : '(100).'),
    MATH_FUNCTION_ARGUMENT_COUNT: (name) => 'Функція "' + name + '" очікує одне число в дужках.',
    SQRT_NEGATIVE: 'Корінь можна брати тільки з числа 0 або більшого.',
    CONDITION_VALUE_INVALID: 'В умові не вдалося отримати число. Перевір обчислення: ділити на нуль не можна.',
    RANDOM_RANGE_ARGUMENT_COUNT: 'Функція "випадково" очікує два числа в дужках: від і до.',
    RANDOM_RANGE_INVALID: 'У "випадково(від, до)" межі мають бути числами, і друге число має бути не меншим за перше.',
    TOO_MANY_NESTED_REPEATS: 'Функції викликають одна одну надто глибоко (більше ' + MAX_RECURSION_DEPTH + ' рівнів). Перевір, чи функція не викликає саму себе.',
    NESTING_TOO_DEEP: 'Програма має забагато вкладених дужок. Максимум ' + MAX_PARSE_DEPTH + ' рівнів.',
    EXPRESSION_NESTING_TOO_DEEP: 'Числовий вираз має забагато вкладених дужок або знаків. Максимум ' + MAX_EXPRESSION_DEPTH + ' рівнів. Спрости вираз або розбий обчислення на змінні.',
    TOO_MANY_REPEATS_IN_LOOP: 'У цьому циклі забагато повторень. Максимум ' + MAX_REPEATS_IN_LOOP + '. Спробуй зменшити N або збільшити крок руху.',
    COMMAND_QUEUE_OVERFLOW: 'У програмі забагато дій (більше ' + MAX_COMMAND_QUEUE_LENGTH + '). Зменш кількість повторень або спрости цикли.',
    GAME_TICK_OVERFLOW: 'Один крок гри виконує надто багато дій (більше ' + MAX_GAME_TICK_OPERATIONS + '). Спрости тіло блоку "грати".',
    EXECUTION_TIMEOUT: 'Програма виконувалась занадто довго (більше ' + (EXECUTION_TIMEOUT_MS / 1000) + ' секунд).',
    EXECUTION_STOPPED_BY_USER: 'Виконання зупинено.',
    CODE_TOO_LONG: 'Код завеликий. Максимальна довжина — ' + MAX_CODE_LENGTH_CHARS + ' символів.',
    AST_TOO_LARGE: 'Програма надто велика (більше ' + MAX_AST_NODES + ' частин). Спробуй розбити її на менші кроки або спростити повторення.',
    CANVAS_OUT_OF_BOUNDS: 'Равлик дійшов до краю полотна. Зменш відстань або поверни його.',
    SAVE_IMAGE_ERROR: 'Не вдалося зберегти малюнок. Спробуй ще раз.',
    SAVE_IMAGE_SECURITY_ERROR: 'Браузер не дозволив зберегти малюнок (обмеження безпеки). Спробуй зробити скріншот.',
    SAVE_CODE_ERROR: 'Не вдалося зберегти код. Спробуй ще раз.',
    SHARE_LINK_INVALID: 'Посилання з кодом пошкоджене або неповне.',
    SHARE_LINK_TOO_LONG: 'Посилання з кодом завелике. Скористайся кнопкою "Код".',
    CANVAS_NOT_SUPPORTED: 'Твій браузер не підтримує полотно для малювання (Canvas). Спробуй інший браузер.',
    CANVAS_CONTEXT_ERROR: 'Не вдалося підготувати полотно для малювання. Онови сторінку або спробуй інший браузер.',
    FUNCTION_NAME_RESERVED: (name) => 'Назва "' + name + '" вже зайнята командою. Обери іншу.',
    FUNCTION_NAME_INVALID: (name) => 'Назва функції "' + name + '" не підходить. Використовуй літери, цифри або _.',
    FUNCTION_NAME_CONFLICT_VARIABLE: (name) => 'Назва "' + name + '" вже використовується як змінна. Обери іншу назву для функції.',
    FUNCTION_PARAM_INVALID: (name) => 'Назва параметра "' + name + '" не підходить. Використовуй літери, цифри або _.',
    FUNCTION_PARAM_RESERVED: (name) => 'Параметр "' + name + '" не може мати назву вбудованої команди.',
    FUNCTION_PARAM_DUPLICATE: (name) => 'Параметр "' + name + '" зустрічається двічі. Кожен параметр має мати унікальну назву.',
    FUNCTION_DECLARATION_SYNTAX: 'Я не зрозумів, як створити функцію. Використай формат: створити назва(параметр) ( ... ).',
    FUNCTION_BODY_EMPTY: (name) => 'Функція "' + name + '" порожня. Додай хоча б одну команду.',
    FUNCTION_ALREADY_EXISTS: (name) => 'Функція "' + name + '" вже існує. Обери іншу назву або видали попереднє оголошення.',
    FUNCTION_CALL_SYNTAX: (name) => 'Виклик "' + name + '" записано неправильно. Перевір дужки та аргументи: ' + name + '() або ' + name + '(значення).',
    FUNCTION_ARGUMENT_COUNT: (name, expected, actual) => 'У виклику "' + name + '" неправильна кількість аргументів. Функція очікує ' + expected + ', а отримала ' + actual + '.',
    FUNCTION_ARGUMENT_INVALID: (name, value) => 'У виклику "' + name + '" аргумент "' + value + '" має бути числом.',
    VARIABLE_DECLARATION_SYNTAX: 'Я не зрозумів створення змінної. Використай формат: створити назва = число.',
    VARIABLE_NAME_INVALID: (name) => 'Назва змінної "' + name + '" не підходить. Використовуй літери, цифри або _.',
    VARIABLE_NAME_RESERVED: (name) => 'Назва "' + name + '" вже зайнята командою. Обери іншу.',
    VARIABLE_NAME_CONFLICT_FUNCTION: (name) => 'Назва "' + name + '" вже використовується як функція. Обери іншу назву для змінної.',
    VARIABLE_ALREADY_DECLARED: (name) => 'Змінна "' + name + '" вже створена. Щоб змінити значення, використай: ' + name + ' = нове_значення.',
    VARIABLE_VALUE_INVALID: (name, value) => 'Для змінної "' + name + '" потрібне число, а не "' + value + '".',
    UNDEFINED_VARIABLE: (name) => 'Я не знайшов змінну "' + name + '". Спочатку створи її: створити ' + name + ' = число.',
    NO_WAIT_VALUE: 'Після команди "чекати" треба вказати кількість секунд.',
    INVALID_WAIT_VALUE: (value) => 'Після "чекати" має бути число секунд, а не "' + value + '".',
    WAIT_OUT_OF_RANGE: () => 'Час очікування має бути від ' + MIN_WAIT_SECONDS + ' до ' + MAX_WAIT_SECONDS + ' секунд.',
    WAIT_IN_GAME_MODE: 'Команда "чекати" не працює всередині "грати (...)". У грі рух і так оновлюється сам, багато разів за секунду.',
    GAME_NOT_SUPPORTED_HERE: 'Команда "грати" не підтримується в цьому режимі запуску.',
    GAME_MODE_TOP_LEVEL_ONLY: 'Якщо у програмі є "грати (...)", поза всіма дужками можна писати лише "створити ... = ..." та оголошення функцій. Перемісти інші команди всередину блоку "грати".',
    GAME_MODE_SINGLE_BLOCK: 'У програмі має бути лише один блок "грати (...)".',
    GAME_MODE_NESTED_BLOCK: 'Блок "грати (...)" має бути окремо, не всередині інших команд або функцій.',
};

export const SUCCESS_MESSAGES = {
    IMAGE_SAVED: 'Малюнок збережено!',
    CODE_EXECUTED: 'Код виконано успішно!',
};

export const INFO_MESSAGES = {
    EXECUTION_STOPPED: "Виконання зупинено.",
    GAME_VARIABLE_RESET: (name) => 'Змінна "' + name + '" створюється заново на кожному кроці гри. Щоб вона рахувала далі, перенеси рядок "створити ' + name + ' = ..." перед "грати".',
};

export const RAVLYK_SVG_DATA_URL = 'data:image/svg+xml;charset=utf-8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="50,0 15,85 85,85" fill="%234a6fa5"/></svg>'; // Носик у (50,0)



export const CURRENT_YEAR = new Date().getFullYear(); // Для футера
