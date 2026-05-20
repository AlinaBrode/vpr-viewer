(function initTaskGenerator(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  if (root) {
    root.VprTaskGenerator = api;
  }
})(
  typeof globalThis !== "undefined" ? globalThis : this,
  function createTaskGeneratorApi() {
    "use strict";

    const FIRST_STAGE_TASK_IDS = [
      "7.1",
      "7.2",
      "7.3",
      "7.4",
      "7.7",
      "7.8",
      "7.9",
      "7.10",
      "7.11",
      "8.1",
      "8.2",
      "8.3",
      "8.4",
    ];

    const variantGenerators = {
      "7.1": generateTask71,
      "7.2": generateTask72,
      "7.3": generateTask73,
      "7.4": generateTask74,
      "7.7": generateTask77,
      "7.8": generateTask78,
      "7.9": generateTask79,
      "7.10": generateTask710,
      "7.11": generateTask711,
      "8.1": generateTask81,
      "8.2": generateTask82,
      "8.3": generateTask83,
      "8.4": generateTask84,
    };

    function generateVariant(task, options = {}) {
      const seed =
        options.seed ||
        `${task.task_id}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
      const rng = createRng(seed);
      const generator = variantGenerators[task.task_id];

      if (!generator) {
        return buildVariant(task, seed, {
          supported: false,
          prompt:
            "Для этого задания генератор пока не подключён. Можно смотреть спецификацию, но вариант ещё не создаётся автоматически.",
          answer: null,
          params: {},
          checks: [
            {
              ok: false,
              message: "Нет реализованного генератора для этого task_id.",
            },
          ],
        });
      }

      try {
        return buildVariant(task, seed, generator(task, rng));
      } catch (error) {
        return buildVariant(task, seed, {
          supported: false,
          prompt: "Генерация завершилась ошибкой.",
          answer: null,
          params: { error: error.message },
          checks: [{ ok: false, message: error.message }],
        });
      }
    }

    function generateBatchForTask(task, options = {}) {
      const count = normalizeCount(options.count, 20);
      const seedBase = options.seedBase || `${task.task_id}-${Date.now()}`;
      const maxAttempts = options.maxAttempts || count * 10;
      const generatedAt = new Date().toISOString();
      const variants = [];
      const rejected = [];
      const seen = new Set();

      for (let attempt = 0; variants.length < count && attempt < maxAttempts; attempt++) {
        const seed = `${seedBase}-${attempt + 1}`;
        const variant = generateVariant(task, { seed });
        const fingerprint = variantFingerprint(variant);
        const duplicate = seen.has(fingerprint);
        const valid = Boolean(variant.validation && variant.validation.valid);

        if (valid && !duplicate) {
          seen.add(fingerprint);
          variants.push(variant);
        } else {
          rejected.push({
            seed,
            task_id: task.task_id,
            reason: duplicate ? "duplicate" : "invalid",
            validation: variant.validation || null,
          });
        }
      }

      return {
        schema_version: "generated_variants_v1",
        generated_at: generatedAt,
        mode: "task_batch",
        source_task_id: task.task_id,
        requested_count: count,
        produced_count: variants.length,
        rejected_count: rejected.length,
        supported: Boolean(variantGenerators[task.task_id]),
        variants,
        rejected,
        summary: summarizeVariants(variants, rejected),
      };
    }

    function generateDataset(tasks, options = {}) {
      const count = normalizeCount(options.count, 20);
      const seedBase = options.seedBase || `first-stage-${Date.now()}`;
      const taskId = options.taskId || null;
      const selectedTasks = taskId
        ? tasks.filter((task) => task.task_id === taskId)
        : tasks.filter((task) => FIRST_STAGE_TASK_IDS.includes(task.task_id));

      if (!selectedTasks.length) {
        throw new Error(taskId ? `Задание ${taskId} не найдено.` : "Нет заданий первого этапа.");
      }

      const generatedAt = new Date().toISOString();
      const variants = [];
      const rejected = [];
      const seen = new Set();
      const maxAttempts = options.maxAttempts || count * 20;

      for (let attempt = 0; variants.length < count && attempt < maxAttempts; attempt++) {
        const task = selectedTasks[attempt % selectedTasks.length];
        const seed = `${seedBase}-${task.task_id}-${attempt + 1}`;
        const variant = generateVariant(task, { seed });
        const fingerprint = `${task.task_id}:${variantFingerprint(variant)}`;
        const duplicate = seen.has(fingerprint);
        const valid = Boolean(variant.validation && variant.validation.valid);

        if (valid && !duplicate) {
          seen.add(fingerprint);
          variants.push(variant);
        } else {
          rejected.push({
            seed,
            task_id: task.task_id,
            reason: duplicate ? "duplicate" : "invalid",
            validation: variant.validation || null,
          });
        }
      }

      return {
        schema_version: "generated_variants_v1",
        generated_at: generatedAt,
        mode: taskId ? "single_task_dataset" : "first_stage_dataset",
        requested_count: count,
        produced_count: variants.length,
        rejected_count: rejected.length,
        first_stage_task_ids: FIRST_STAGE_TASK_IDS,
        selected_task_ids: selectedTasks.map((task) => task.task_id),
        variants,
        rejected,
        summary: summarizeVariants(variants, rejected),
      };
    }

    function buildVariant(task, seed, result) {
      const checks = result.checks || [];
      const valid = result.supported !== false && checks.every((checkItem) => checkItem.ok);

      return {
        variant_id: `${task.task_id}:${hashString(seed).toString(16)}`,
        task_id: task.task_id,
        source_task_id: task.task_id,
        generated_at: new Date().toISOString(),
        seed,
        supported: result.supported !== false,
        prompt: result.prompt || "",
        choices: result.choices || null,
        answer: result.answer ?? null,
        answer_format: result.answer_format || task.answer_format || task.response_type || "",
        params: result.params || {},
        validation: {
          valid,
          checks,
        },
        source: {
          checked_skill: task.checked_skill,
          answer_format: task.answer_format || task.response_type || "",
          generation_group: task.generation_group,
          risk: task.risk,
          generation_requirements: task.generation_requirements || null,
        },
      };
    }

    function generateTask71(task, rng) {
      const categories = {
        "устройства ввода информации": [
          "сканер",
          "микрофон",
          "клавиатура",
          "мышь",
          "веб-камера",
          "тачпад",
        ],
        "устройства вывода информации": [
          "монитор",
          "принтер",
          "колонки",
          "проектор",
          "наушники",
        ],
        "устройства хранения информации": [
          "жёсткий диск",
          "SSD-накопитель",
          "USB-флеш-накопитель",
          "карта памяти",
          "DVD-диск",
        ],
        "устройства обработки информации": [
          "процессор",
          "видеокарта",
          "нейронный процессор",
          "сопроцессор",
        ],
      };

      const targetCategory = pick(Object.keys(categories), rng);
      const correctItems = sample(categories[targetCategory], 3, rng).map((text) => ({
        text,
        correct: true,
      }));
      const distractors = Object.entries(categories)
        .filter(([category]) => category !== targetCategory)
        .flatMap(([, items]) => items)
        .map((text) => ({ text, correct: false }));
      const options = shuffle([...correctItems, ...sample(distractors, 5, rng)], rng);
      const answer = options
        .map((item, index) => (item.correct ? String(index + 1) : ""))
        .filter(Boolean)
        .join("");

      return {
        prompt: `Выберите ${targetCategory} и запишите в ответе их номера в порядке возрастания.`,
        choices: options.map((item) => item.text),
        answer,
        params: { target_category: targetCategory, option_count: options.length },
        checks: [
          check(answer.length > 0, "Есть хотя бы один правильный вариант."),
          check(unique(options.map((item) => item.text)).length === options.length, "Варианты не повторяются."),
          check(options.length === 8, "Сформировано 8 вариантов, как в демо-формате."),
        ],
      };
    }

    function generateTask72(task, rng) {
      const folders = [
        "Документы",
        "Фотографии",
        "Проекты",
        "Школа",
        "Материалы",
        "Архив",
        "Работа",
        "Задания",
      ];
      const files = ["Фото.jpg", "Отчёт.docx", "Задание.txt", "Справка.pdf"];
      const subfolders = ["Лето", "Новая", "Итоги", "Черновики", "2026"];
      const drive = pick(["C:", "D:"], rng);
      const pathParts = sample(folders, 2, rng);
      const file = pick(files, rng);
      const subfolder = pick(subfolders, rng);
      const basePath = `${drive}\\${pathParts.join("\\")}`;
      const correctPath = `${basePath}\\${file}`;
      const finalPath = `${basePath}\\${subfolder}\\${file}`;

      const rawChoices = [
        `${basePath}\\`,
        correctPath,
        `${drive}\\${[...pathParts].reverse().join("\\")}\\${file}`,
        `${drive}\\${pathParts[0]}\\${subfolder}\\${file}`,
      ];
      const choices = shuffle(unique(rawChoices), rng).slice(0, 4);
      const answer = String(choices.indexOf(correctPath) + 1);

      return {
        prompt: `В некотором каталоге хранился файл ${file}. После того как в этом каталоге создали подкаталог ${subfolder} и переместили в него файл ${file}, полное имя файла стало ${finalPath}\nУкажите полное имя этого файла до перемещения.`,
        choices,
        answer,
        params: { drive, base_path: basePath, file_name: file, new_subfolder: subfolder },
        checks: [
          check(choices.length === 4, "Сформировано 4 варианта ответа."),
          check(choices.filter((choice) => choice === correctPath).length === 1, "Ровно один правильный вариант."),
          check(Number(answer) > 0, "Правильный вариант найден."),
        ],
      };
    }

    function generateTask73(task, rng) {
      const byType = {
        "текстовый файл": ["docx", "txt", "odt", "rtf"],
        "звуковой файл": ["mp3", "wav", "ogg", "flac"],
        "архив": ["zip", "rar", "7z", "tar"],
        "графический файл": ["png", "jpg", "gif", "svg"],
      };

      const required = Object.entries(byType).map(([type, extensions]) => ({
        extension: pick(extensions, rng),
        type,
      }));
      const selectedKeys = new Set(required.map((item) => item.extension));
      const pool = Object.entries(byType)
        .flatMap(([type, extensions]) =>
          extensions.map((extension) => ({ extension, type })),
        )
        .filter((item) => !selectedKeys.has(item.extension));
      const selected = shuffle([...required, ...sample(pool, 3, rng)], rng);
      const typeList = shuffle(unique(selected.map((item) => item.type)), rng);
      const answer = selected
        .map((item) => String(typeList.indexOf(item.type) + 1))
        .join("");

      return {
        prompt:
          "Установите соответствие между расширениями и типами файлов. Запишите выбранные цифры под соответствующими буквами.",
        choices: [
          `Расширения: ${selected.map((item, index) => `${letter(index)}) ${item.extension}`).join("; ")}`,
          `Типы файлов: ${typeList.map((type, index) => `${index + 1}) ${type}`).join("; ")}`,
        ],
        answer,
        params: { extension_count: selected.length, type_order: typeList },
        checks: [
          check(selected.length === 7, "Выбрано 7 расширений."),
          check(answer.length === selected.length, "Длина ответа совпадает с числом расширений."),
          check(typeList.length >= 3, "В задании есть несколько типов файлов."),
        ],
      };
    }

    function generateTask74(task, rng) {
      const protocols = ["http", "https", "ftp"];
      const domains = [
        ["test", "org"],
        ["school", "edu"],
        ["files", "net"],
        ["archive", "ru"],
        ["data", "info"],
      ];
      const files = [
        ["info", "docx"],
        ["report", "pdf"],
        ["data", "xml"],
        ["photo", "jpg"],
        ["table", "xlsx"],
      ];

      const protocol = pick(protocols, rng);
      const [domainName, domainZone] = pick(domains, rng);
      const [fileName, extension] = pick(files, rng);
      const ordered = [
        protocol,
        "://",
        domainName,
        `.${domainZone}`,
        "/",
        `${fileName}.`,
        extension,
      ];
      const shuffled = shuffle(
        ordered.map((fragment, order) => ({ fragment, order })),
        rng,
      );
      const answer = ordered
        .map((_, order) => String(shuffled.findIndex((item) => item.order === order) + 1))
        .join("");
      const url = `${protocol}://${domainName}.${domainZone}/${fileName}.${extension}`;

      return {
        prompt: `Доступ к файлу ${fileName}.${extension}, находящемуся на сервере ${domainName}.${domainZone}, осуществляется по протоколу ${protocol}. Фрагменты адреса файла закодированы цифрами. Запишите последовательность этих цифр, кодирующую адрес файла в сети Интернет.`,
        choices: shuffled.map((item) => item.fragment),
        answer,
        params: {
          protocol,
          domain_parts: [domainName, domainZone],
          file_name: fileName,
          extension,
          url,
        },
        checks: [
          check(shuffled.length === 7, "URL разбит на 7 фрагментов."),
          check(answer.length === 7, "Ответ содержит 7 номеров фрагментов."),
          check(new Set(shuffled.map((item) => item.fragment)).size === 7, "Фрагменты не повторяются."),
        ],
      };
    }

    function generateTask77(task, rng) {
      const storageGb = pick([1, 2, 4, 8, 16, 32], rng);
      const fileMb = pick([128, 256, 512, 1024], rng);
      const answer = String((storageGb * 1024) / fileMb);

      return {
        prompt: `Сколько файлов размером ${fileMb} Мбайт может уместиться на носителе объёмом ${storageGb} Гбайт?`,
        answer,
        params: { storage_size: storageGb, storage_unit: "Гбайт", file_size: fileMb, file_unit: "Мбайт" },
        checks: [
          check(Number.isInteger(Number(answer)), "Ответ является целым числом."),
          check(Number(answer) > 0, "Ответ положительный."),
        ],
      };
    }

    function generateTask78(task, rng) {
      const alphabetPower = pick([16, 32, 64, 256], rng);
      const bitsPerSymbol = Math.log2(alphabetPower);
      const symbolOptions = [16, 24, 32, 40, 48, 56, 64, 72, 80].filter(
        (count) => (count * bitsPerSymbol) % 8 === 0,
      );
      const symbolCount = pick(symbolOptions, rng);
      const answerBytes = (symbolCount * bitsPerSymbol) / 8;

      return {
        prompt: `Сообщение, записанное буквами ${alphabetPower}-символьного алфавита, содержит ${symbolCount} символов. Чему равен информационный объём этого сообщения в байтах? Единицы измерения писать не нужно.`,
        answer: String(answerBytes),
        params: { alphabet_power: alphabetPower, symbol_count: symbolCount, target_unit: "байт" },
        checks: [
          check(Number.isInteger(symbolCount), "Количество символов целое."),
          check(Number.isInteger(answerBytes), "Ответ в байтах целый."),
        ],
      };
    }

    function generateTask79(task, rng) {
      const answerKb = pick([256, 512, 1000, 1500, 2000, 4096], rng);
      const timeValue = pick([2, 4, 8, 10, 16], rng);
      const speedBps = (answerKb * 1024 * 8) / timeValue;

      return {
        prompt: `Скорость передачи данных через некоторое соединение равна ${formatNumber(speedBps)} бит/c. Передача файла через данное соединение заняла ${timeValue} секунд. Определите размер файла в Кбайт. Единицы измерения писать не нужно.`,
        answer: String(answerKb),
        params: {
          speed_value: speedBps,
          speed_unit: "бит/c",
          time_value: timeValue,
          time_unit: "секунд",
          target_size_unit: "Кбайт",
        },
        checks: [
          check(Number.isInteger(speedBps), "Скорость получилась целым числом бит/c."),
          check(Number.isInteger(answerKb), "Ответ является целым числом Кбайт."),
        ],
      };
    }

    function generateTask710(task, rng) {
      const phrases = [
        "Мама мыла раму.",
        "Информатика важна.",
        "Данные переданы.",
        "Файл был сохранён.",
        "Кодировка Unicode.",
      ];
      const bits = pick([8, 16, 32], rng);
      const text = pick(phrases, rng);
      const symbolCount = Array.from(text).length;
      const answer = String((symbolCount * bits) / 8);

      return {
        prompt: `В одной из кодировок Unicode каждый символ кодируется ${bits} битами. Определите информационный объём в байтах следующего предложения в данной кодировке:\n${text}\nЕдиницы измерения писать не нужно.`,
        answer,
        params: { encoding_bits_per_symbol: bits, text, symbol_count: symbolCount, target_unit: "байт" },
        checks: [
          check(Number.isInteger(Number(answer)), "Ответ в байтах целый."),
          check(symbolCount > 0, "Текст непустой."),
        ],
      };
    }

    function generateTask711(task, rng) {
      const colors = [
        { name: "Белый", rgb: [255, 255, 255] },
        { name: "Чёрный", rgb: [0, 0, 0] },
        { name: "Красный", rgb: [255, 0, 0] },
        { name: "Зелёный", rgb: [0, 255, 0] },
        { name: "Синий", rgb: [0, 0, 255] },
        { name: "Жёлтый", rgb: [255, 255, 0] },
        { name: "Пурпурный", rgb: [255, 0, 255] },
        { name: "Голубой", rgb: [0, 255, 255] },
      ];
      const correct = pick(colors, rng);
      const options = shuffle(
        [correct, ...sample(colors.filter((color) => color.name !== correct.name), 3, rng)],
        rng,
      );
      const answer = String(options.findIndex((color) => color.name === correct.name) + 1);

      return {
        prompt: `Какой цвет в цветовой модели RGB кодируется как (${correct.rgb.join(", ")})?`,
        choices: options.map((color) => color.name),
        answer,
        params: { rgb_value: correct.rgb, color_name_dictionary: colors.map((color) => color.name) },
        checks: [
          check(options.length === 4, "Сформировано 4 варианта ответа."),
          check(Number(answer) > 0, "Правильный вариант найден."),
        ],
      };
    }

    function generateTask81(task, rng) {
      const conversions = [
        [10, 2],
        [10, 8],
        [10, 16],
        [2, 10],
        [8, 10],
        [16, 10],
        [2, 8],
        [8, 2],
        [16, 2],
        [8, 16],
      ];
      const [sourceBase, targetBase] = pick(conversions, rng);
      const decimal = randInt(20, 200, rng);
      const sourceNumber = decimal.toString(sourceBase).toUpperCase();
      const answer = decimal.toString(targetBase).toUpperCase();

      return {
        prompt: `Переведите число ${sourceNumber}${sourceBase === 10 ? "" : "_" + sourceBase} в систему счисления с основанием ${targetBase}. Основание системы писать не нужно.`,
        answer,
        params: { source_number: sourceNumber, source_base: sourceBase, target_base: targetBase },
        checks: [
          check(parseInt(sourceNumber, sourceBase) === decimal, "Исходное число корректно читается в своей системе."),
          check(answer.length > 0, "Ответ непустой."),
        ],
      };
    }

    function generateTask82(task, rng) {
      const minValue = randInt(40, 140, rng);
      const maxValue = randInt(minValue + 20, Math.min(240, minValue + 100), rng);
      const systems = [2, 8, 16];
      const leftBase = pick(systems, rng);
      const rightBase = pick(systems, rng);
      const correctValue = randInt(minValue + 1, maxValue - 1, rng);
      const wrongValues = new Set();
      wrongValues.add(randInt(1, minValue - 1, rng));
      wrongValues.add(randInt(maxValue + 1, 255, rng));
      while (wrongValues.size < 3) {
        const below = rng() < 0.5;
        wrongValues.add(below ? randInt(1, minValue - 1, rng) : randInt(maxValue + 1, 255, rng));
      }

      const options = shuffle(
        [{ value: correctValue, correct: true }, ...[...wrongValues].map((value) => ({ value, correct: false }))],
        rng,
      );
      const answer = String(options.findIndex((option) => option.correct) + 1);

      return {
        prompt: `Какое из чисел a, записанных в двоичной системе счисления, удовлетворяет условию ${minValue.toString(leftBase).toUpperCase()}_${leftBase} < a < ${maxValue.toString(rightBase).toUpperCase()}_${rightBase}?`,
        choices: options.map((option) => option.value.toString(2).padStart(8, "0")),
        answer,
        params: {
          left_boundary: minValue,
          left_base: leftBase,
          right_boundary: maxValue,
          right_base: rightBase,
          option_base: 2,
        },
        checks: [
          check(options.filter((option) => option.correct).length === 1, "Ровно один правильный вариант."),
          check(options.every((option) => option.value > 0 && option.value <= 255), "Все варианты в допустимом диапазоне."),
        ],
      };
    }

    function generateTask83(task, rng) {
      const base = pick([8, 16], rng);
      const operation = pick(["+", "-"], rng);
      let a = randInt(60, 400, rng);
      let b = randInt(10, 120, rng);
      if (operation === "-" && b > a) [a, b] = [b, a];
      const result = operation === "+" ? a + b : a - b;

      return {
        prompt: `Выполните ${operation === "+" ? "сложение" : "вычитание"}: ${a.toString(base).toUpperCase()}_${base} ${operation} ${b.toString(base).toUpperCase()}_${base}. Ответ запишите в системе счисления с основанием ${base}. Основание системы писать не нужно.`,
        answer: result.toString(base).toUpperCase(),
        params: { base, operation, operand_a: a, operand_b: b },
        checks: [
          check(result >= 0, "Результат не отрицательный."),
          check(result.toString(base).length > 0, "Ответ вычислен."),
        ],
      };
    }

    function generateTask84(task, rng) {
      const operation = pick(["+", "-"], rng);
      let a = randInt(20, 120, rng);
      let b = randInt(3, 40, rng);
      if (operation === "-" && b > a) [a, b] = [b, a];
      const result = operation === "+" ? a + b : a - b;

      return {
        prompt: `Выполните ${operation === "+" ? "сложение" : "вычитание"}: ${a.toString(2)}_2 ${operation} ${b.toString(2)}_2. Ответ запишите в двоичной системе счисления. Основание системы писать не нужно.`,
        answer: result.toString(2),
        params: {
          operation,
          binary_operand_a: a.toString(2),
          binary_operand_b: b.toString(2),
        },
        checks: [
          check(result >= 0, "Результат не отрицательный."),
          check(/^[01]+$/.test(result.toString(2)), "Ответ записан двоичным числом."),
        ],
      };
    }

    function summarizeVariants(variants, rejected) {
      const byTask = {};
      variants.forEach((variant) => {
        const id = variant.task_id;
        if (!byTask[id]) {
          byTask[id] = { produced_count: 0, valid_count: 0 };
        }

        byTask[id].produced_count += 1;
        if (variant.validation && variant.validation.valid) {
          byTask[id].valid_count += 1;
        }
      });

      return {
        valid_count: variants.filter((variant) => variant.validation && variant.validation.valid).length,
        invalid_count: variants.filter((variant) => !variant.validation || !variant.validation.valid).length,
        rejected_count: rejected.length,
        by_task: byTask,
      };
    }

    function variantFingerprint(variant) {
      return JSON.stringify({
        task_id: variant.task_id,
        prompt: variant.prompt,
        choices: variant.choices || [],
        answer: variant.answer,
      });
    }

    function normalizeCount(value, fallback) {
      const count = Number(value || fallback);
      if (!Number.isInteger(count) || count < 1) {
        throw new Error("Количество вариантов должно быть положительным целым числом.");
      }
      return count;
    }

    function createRng(seed) {
      let state = hashString(seed);
      return function rng() {
        state += 0x6d2b79f5;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
      };
    }

    function hashString(value) {
      const text = String(value);
      let hash = 1779033703 ^ text.length;
      for (let i = 0; i < text.length; i++) {
        hash = Math.imul(hash ^ text.charCodeAt(i), 3432918353);
        hash = (hash << 13) | (hash >>> 19);
      }
      return hash >>> 0;
    }

    function randInt(min, max, rng) {
      return Math.floor(rng() * (max - min + 1)) + min;
    }

    function pick(items, rng) {
      return items[Math.floor(rng() * items.length)];
    }

    function shuffle(items, rng) {
      const result = [...items];
      for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
      }
      return result;
    }

    function sample(items, count, rng) {
      return shuffle(items, rng).slice(0, count);
    }

    function check(ok, message) {
      return { ok: Boolean(ok), message };
    }

    function letter(index) {
      return String.fromCharCode(1040 + index);
    }

    function formatNumber(value) {
      return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    }

    function unique(values) {
      return [...new Set(values.filter(Boolean))].sort((a, b) =>
        String(a).localeCompare(String(b), "ru"),
      );
    }

    return {
      FIRST_STAGE_TASK_IDS,
      SUPPORTED_TASK_IDS: FIRST_STAGE_TASK_IDS,
      generateVariant,
      generateBatchForTask,
      generateDataset,
    };
  },
);
