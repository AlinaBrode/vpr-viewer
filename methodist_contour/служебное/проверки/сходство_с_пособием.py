#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Проверка варианта задания 2 на 100%-е дословное совпадение с пособием 2025.

Заблокирован только тот случай, когда полный путь в проверяемом тексте
дословно совпадает (с точностью до регистра) с полным путём, упомянутым
в любом из 25 вариантов пособия (правильный ответ, дистрактор или часть
условия).

Совпадение отдельного имени папки/файла или короткой цепочки 2 папок
само по себе НЕ является нарушением — обычные слова (Школа, Учёба,
Документы и т.д.) можно использовать в новых вариантах в другом контексте.

Источник запрещённых путей — задания/задание_02_путь_к_файлу/образцы_из_пособия.md
(раздел 3 «25 оригинальных вариантов задания 2», плюс любые другие
полные пути в файле — парсер находит их все автоматически).

Использование как модуль:
    from сходство_с_пособием import is_similar
    similar, reason = is_similar(текст_варианта)

Использование как CLI:
    python3 сходство_с_пособием.py путь/к/1.txt
    cat 1.txt | python3 сходство_с_пособием.py -

Код выхода:
    0  — пересечений не найдено
    1  — найдено пересечение (текст причины — в stderr)
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
def _find_образцы_path() -> Path:
    default = (
        ROOT
        / "задания"
        / "задание_02_путь_к_файлу"
        / "служебное"
        / "образцы_из_пособия.md"
    )
    if default.exists():
        return default

    # In transferred archives the й character can be stored in a decomposed
    # Unicode form, so locate the task folder by a stable prefix as fallback.
    tasks_dir = ROOT / "задания"
    if tasks_dir.exists():
        for task_dir in tasks_dir.glob("задание_02_путь_к_фа*лу"):
            candidate = task_dir / "служебное" / "образцы_из_пособия.md"
            if candidate.exists():
                return candidate
    return default


ОБРАЗЦЫ_PATH = _find_образцы_path()


# Полный путь: буква диска + двоеточие + хотя бы один сегмент через '\'.
# Точки внутри сегментов разрешены (это расширения файлов).
# Хвостовые знаки препинания (точка, запятая, точка с запятой, двоеточие)
# обрезаются постпроцессом, чтобы не приклеить пунктуацию из текста.
_PATH_RE = re.compile(r"[A-Za-z]:(?:\\[^\\\s)]+)+")
_TRAILING_PUNCT = ".,;:!?`*'\"»)]}"


def _norm(s: str) -> str:
    """Нормализация пути для сравнения: убрать края, обрезать висящую
    пунктуацию из текста, привести к нижнему регистру.
    """
    return s.strip().rstrip(_TRAILING_PUNCT).lower()


def _extract_paths(text: str) -> list[str]:
    """Достаёт из произвольного текста все полные пути формата X:\\…\\…"""
    return [p.rstrip(_TRAILING_PUNCT) for p in _PATH_RE.findall(text)]


def _load_запретные_пути() -> set[str]:
    """Парсит образцы_из_пособия.md и возвращает множество всех полных путей,
    которые в нём встречаются (нормализованных)."""
    if not ОБРАЗЦЫ_PATH.exists():
        raise FileNotFoundError(f"Не найден файл образцов: {ОБРАЗЦЫ_PATH}")
    text = ОБРАЗЦЫ_PATH.read_text(encoding="utf-8")
    return {_norm(p) for p in _extract_paths(text)}


ЗАПРЕТНЫЕ_ПУТИ = _load_запретные_пути()


def is_similar(text: str) -> tuple[bool, str]:
    """Проверяет вариант на 100%-е совпадение с пособием.

    Возвращает (True, причина), если хотя бы один полный путь в проверяемом
    тексте дословно совпадает с путём из пособия. Иначе (False, '').
    """
    for path in _extract_paths(text):
        if _norm(path) in ЗАПРЕТНЫЕ_ПУТИ:
            return True, f"полный путь «{path}» дословно совпадает с пособием"
    return False, ""


def main():
    if len(sys.argv) < 2:
        sys.stderr.write(
            "Использование: python3 сходство_с_пособием.py <путь.txt|->\n"
        )
        sys.exit(2)
    arg = sys.argv[1]
    text = sys.stdin.read() if arg == "-" else Path(arg).read_text(encoding="utf-8")
    similar, reason = is_similar(text)
    if similar:
        sys.stderr.write(f"СОВПАДЕНИЕ С ПОСОБИЕМ: {reason}\n")
        sys.exit(1)
    print("OK")
    sys.exit(0)


if __name__ == "__main__":
    main()
