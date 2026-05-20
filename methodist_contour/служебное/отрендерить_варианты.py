#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Собирает все варианты задания в один HTML для быстрого визуального обзора.

Структура:
  - сверху  — «В работе» (варианты в корне `генерация/`, ждут валидации)
  - средняя — «Принято» (`генерация/принято/`, зелёный фон)
  - снизу   — «Брак» (`генерация/брак/`, красный фон)

Использование:
    python3 служебное/отрендерить_варианты.py <путь_к_папке_задания>

Пример:
    python3 служебное/отрендерить_варианты.py задания/задание_02_путь_к_файлу

Что делает:
- Парсит все *.txt из `<задание>/генерация/`, `<задание>/генерация/принято/`,
  `<задание>/генерация/брак/`.
- Рендерит каждый вариант как карточку с условием, вариантами ответа и подсветкой
  правильного.
- Сохраняет `обзор.html` в `<задание>/генерация/` рядом с .txt-файлами.
  HTML самодостаточный — открывается двойным кликом без сервера.
"""

import html
import re
import sys
from pathlib import Path


# Имя варианта: префиксный номер + опциональный суффикс из любых символов.
# Поддерживает Finder-копии («3 копия.txt», «3 копия 2.txt», «3 (1).txt»)
# и ручные пометки («3_v2.txt», «3-старая.txt»). Главное — начинается с цифр.
VARIANT_FILENAME_RE = re.compile(r"^(\d+)(.*)\.txt$")


def parse_variant_txt(text: str) -> dict:
    """Парсит .txt варианта в структуру для рендера.

    Формат файла (блоки разделены пустыми строками):
        # <мета-строка>
                                        <- пустая
        <шапка и описание действий>
                                        <- пустая
        <вопрос>
                                        <- пустая
        1) <вариант 1>
        2) <вариант 2>
        3) <вариант 3>
        4) <вариант 4>
                                        <- пустая
        Правильный ответ: <N>
    """
    # Разбиваем на блоки по пустым строкам (схлопывая множественные пустые).
    blocks: list[list[str]] = []
    current: list[str] = []
    for raw in text.splitlines():
        line = raw.rstrip()
        if line:
            current.append(line)
        elif current:
            blocks.append(current)
            current = []
    if current:
        blocks.append(current)

    мета = ""
    условие = ""
    вопрос = ""
    варианты: list[str] = []
    правильный = None

    for block in blocks:
        joined = "\n".join(block).strip()
        # Блок мета: одна строка, начинается с '#'
        if not мета and len(block) == 1 and block[0].startswith("#"):
            мета = block[0].lstrip("#").strip()
            continue
        # Блок правильного ответа
        m = re.match(r"^Правильный ответ:\s*(\d+)\s*$", joined)
        if m:
            правильный = int(m.group(1))
            continue
        # Блок вариантов ответа — все строки начинаются с цифрой и ')'
        if all(re.match(r"^[1-9]\)\s*.+$", l) for l in block):
            варианты = [re.match(r"^[1-9]\)\s*(.+)$", l).group(1).strip() for l in block]
            continue
        # Прочие блоки: первый — условие, следующий (если есть) — вопрос
        if not условие:
            условие = joined
        elif not вопрос:
            вопрос = joined
        else:
            # Запас прочности: добавляем к условию через перевод строки
            условие += "\n\n" + joined

    return {
        "мета": мета,
        "условие": условие,
        "вопрос": вопрос,
        "варианты": варианты,
        "правильный": правильный,
    }


def read_variants(folder: Path) -> list[tuple[int, str, str, dict]]:
    """Читает все .txt варианты из папки.

    Возвращает список (номер, суффикс_имени, имя_файла_без_расширения, parsed)
    отсортированный по (номер, суффикс) — оригинал «3.txt» идёт раньше копий
    «3 копия.txt». Файлы с именами, не начинающимися с цифр, игнорируются.
    """
    if not folder.is_dir():
        return []
    out = []
    for p in folder.iterdir():
        if not p.is_file() or p.suffix != ".txt":
            continue
        m = VARIANT_FILENAME_RE.match(p.name)
        if not m:
            continue
        n = int(m.group(1))
        суффикс = m.group(2)
        отображаемое_имя = p.stem  # имя без .txt
        try:
            parsed = parse_variant_txt(p.read_text(encoding="utf-8"))
        except Exception as e:  # noqa: BLE001
            parsed = {"мета": "", "условие": f"[ошибка парсинга: {e}]",
                      "вопрос": "", "варианты": [], "правильный": None}
        out.append((n, суффикс, отображаемое_имя, parsed))
    out.sort(key=lambda x: (x[0], x[1]))
    return out


CSS = """
:root { --bg: #fff; --txt: #222; --muted: #888; --border: #ddd;
        --принято-bg: #e8f5e9; --принято-border: #66bb6a;
        --брак-bg: #ffebee;   --брак-border: #ef5350;
        --новое-bg: #fffde7;  --новое-border: #ffd54f; }
body { font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif;
       max-width: 1300px; margin: 24px auto; padding: 0 20px; color: var(--txt); background: #fafafa; }
h1 { font-size: 24px; margin: 0 0 4px 0; }
.subtitle { color: var(--muted); margin-bottom: 24px; font-size: 13px; }
.section { margin: 32px 0 16px 0; }
.section-header { display: flex; align-items: baseline; gap: 10px;
                   padding: 12px 16px; border-radius: 6px; margin-bottom: 14px;
                   border-left: 4px solid; background: rgba(0,0,0,0.02); }
.section-header.новое   { border-color: var(--новое-border);   background: #fffbe6; }
.section-header.принято { border-color: var(--принято-border); background: #e8f5e9; }
.section-header.брак    { border-color: var(--брак-border);    background: #ffebee; }
.section-header h2 { font-size: 17px; margin: 0; }
.section-header .count { color: var(--muted); font-size: 13px; }
.cards { display: flex; flex-wrap: wrap; gap: 16px; }
.card { border: 1px solid var(--border); border-radius: 8px; padding: 18px 20px;
         width: 580px; background: var(--bg); box-shadow: 0 1px 2px rgba(0,0,0,0.04); }
.card.новое   { border-color: var(--новое-border);   background: #fffde7; }
.card.принято { border-color: var(--принято-border); background: var(--принято-bg); }
.card.брак    { border-color: var(--брак-border);    background: var(--брак-bg); }
.card .номер { font-weight: bold; color: var(--txt); font-size: 14px; margin-bottom: 10px; }
.card .условие { font-size: 14px; line-height: 1.55; white-space: pre-wrap;
                  margin: 8px 0 10px 0; color: #333; }
.card .вопрос { font-weight: 600; font-size: 14px; margin: 10px 0 8px 0; }
.card ol { padding-left: 24px; margin: 4px 0; font-size: 14px; line-height: 1.7; }
.card li.правильный { color: #1a8033; font-weight: 700; }
.card .ответ { margin-top: 10px; font-size: 13px; color: var(--muted); }
.card .ответ b { color: #1a8033; }
.empty { color: var(--muted); font-style: italic; padding: 8px 4px; }
"""


def render_card(отображаемое_имя: str, parsed: dict, kind: str) -> str:
    parts = [f'<div class="card {kind}">']
    parts.append(f'<div class="номер">Вариант {html.escape(отображаемое_имя)}</div>')

    if parsed["условие"]:
        parts.append(f'<div class="условие">{html.escape(parsed["условие"])}</div>')
    if parsed["вопрос"]:
        parts.append(f'<div class="вопрос">{html.escape(parsed["вопрос"])}</div>')
    if parsed["варианты"]:
        parts.append("<ol>")
        правильный = parsed["правильный"]
        for i, ans in enumerate(parsed["варианты"], start=1):
            cls = "правильный" if правильный == i else ""
            mark = "✓ " if правильный == i else ""
            parts.append(f'<li class="{cls}">{mark}{html.escape(ans)}</li>')
        parts.append("</ol>")
    if parsed["правильный"]:
        parts.append(
            f'<div class="ответ">Правильный ответ: <b>{parsed["правильный"]}</b></div>'
        )
    parts.append("</div>")
    return "".join(parts)


def render_section(title: str, kind: str, variants: list) -> str:
    parts = [f'<div class="section">',
             f'<div class="section-header {kind}">',
             f'<h2>{html.escape(title)}</h2>',
             f'<span class="count">({len(variants)})</span>',
             "</div>"]
    if variants:
        parts.append('<div class="cards">')
        for _n, _suf, отображаемое_имя, parsed in variants:
            parts.append(render_card(отображаемое_имя, parsed, kind))
        parts.append("</div>")
    else:
        parts.append('<div class="empty">— пусто —</div>')
    parts.append("</div>")
    return "".join(parts)


def main() -> int:
    if len(sys.argv) != 2:
        sys.stderr.write(
            "Использование: python3 отрендерить_варианты.py <путь_к_папке_задания>\n"
        )
        return 2

    task_dir = Path(sys.argv[1]).resolve()
    if not task_dir.is_dir():
        sys.stderr.write(f"Не нашёл папку: {task_dir}\n")
        return 1

    gen_dir = task_dir / "генерация"
    if not gen_dir.is_dir():
        sys.stderr.write(
            f"Не нашёл подпапку 'генерация/' в {task_dir}. "
            f"Сначала проверь структуру папки задания.\n"
        )
        return 1

    новые = read_variants(gen_dir)  # корень генерации = в работе
    принято = read_variants(gen_dir / "принято")
    брак = read_variants(gen_dir / "брак")

    название = task_dir.name
    всего = len(новые) + len(принято) + len(брак)

    body = [
        f"<h1>Обзор вариантов: {html.escape(название)}</h1>",
        f'<div class="subtitle">Всего: {всего} • '
        f'В работе: {len(новые)} • '
        f'Принято: {len(принято)} • '
        f'Брак: {len(брак)} • '
        f'<span style="font-family:monospace">{html.escape(str(task_dir))}</span></div>',
        render_section("В работе (ждут валидации)", "новое", новые),
        render_section("Принято", "принято", принято),
        render_section("Брак", "брак", брак),
    ]

    doc = (
        f"<!DOCTYPE html><html lang='ru'><head><meta charset='utf-8'>"
        f"<title>Обзор: {html.escape(название)}</title>"
        f"<style>{CSS}</style></head>"
        f"<body>{''.join(body)}</body></html>"
    )

    out_path = gen_dir / "обзор.html"
    out_path.write_text(doc, encoding="utf-8")
    print(f"Готово: {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
