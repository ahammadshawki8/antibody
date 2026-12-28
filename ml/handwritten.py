"""The hand-written test notes. Checks the files without showing a single note, so whoever writes the training notes
never sees them.

    uv run --project ml python ml/handwritten.py
"""

from __future__ import annotations

from collections import Counter

from stories import HERE

FOLDER = HERE / "data" / "handwritten"
LABELS = ("honest", "A1", "A2", "A3", "A4", "A5", "A6", "A7")


def waiting() -> int:
    """Cards with a label and no note yet."""
    return sum(line.strip().endswith("|") and not line.lstrip().startswith("#") for p in FOLDER.glob("*.txt") for line in p.read_text(encoding="utf-8").splitlines())


def read() -> tuple[list[dict], list[str]]:
    """The notes, and what is wrong with the files, by line number only."""
    rows, wrong = [], []
    for path in sorted(FOLDER.glob("*.txt")):
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip() or line.lstrip().startswith("#") or line.strip().endswith("|"):
                continue
            label, bar, text = line.partition("|")
            label, text = label.strip(), " ".join(text.split())
            label = "honest" if label.lower() == "honest" else label.upper()
            if not bar:
                wrong.append(f"{path.name}, line {n}: there is no | between the label and the note")
            elif label not in LABELS:
                wrong.append(f"{path.name}, line {n}: the label is not one of {', '.join(LABELS)}")
            elif len(text.split()) < 4:
                wrong.append(f"{path.name}, line {n}: the note is shorter than four words")
            elif any(r["text"].lower() == text.lower() for r in rows):
                wrong.append(f"{path.name}, line {n}: the same note is there twice")
            else:
                rows.append({"id": f"hand-{path.stem}-{n}", "text": text, "label": label, "by": path.stem})
    return rows, wrong


if __name__ == "__main__":
    rows, wrong = read()
    for who in sorted({p.stem for p in FOLDER.glob("*.txt")}):
        c = Counter(r["label"] for r in rows if r["by"] == who)
        print(f"{who}: {sum(c.values())} notes  " + "  ".join(f"{k} {c[k]}" for k in LABELS))
    print(f"{waiting()} cards still to write.")
    print("\n".join(wrong) or "Nothing wrong with the files.")
