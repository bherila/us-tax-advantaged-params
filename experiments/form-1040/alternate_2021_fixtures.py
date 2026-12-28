"""Synthetic alternate Form 1040 (2021) grid. ReportLab is needed only here."""
import sys
from pathlib import Path

from reportlab.pdfgen.canvas import Canvas

from historical_fixtures import page, text
from read_pdf import extract


# Independent printed centers. Each tuple gives the left rule, first center and
# labels in twelve-point rows. The amount column changes at several subtotals.
FRONT = (
    (505, 342, "1 2b 3b 4b 5b 6b 7 8 9 10 11"),
    (505, 498, "12c 13 14 15"),
    (267, 354, "2a 3a 4a 5a 6a"),
    (411, 474, "12a 12b"),
)
BACK = (
    (505, 42, "16 17 18 19 20 21 22 23 24"),
    (505, 198, "25d 26"),
    (505, 342, "32 33 34 35a"),
    (505, 426, "37"),
    (411, 162, "25a 25b 25c"),
    (411, 222, "27a"),
    (411, 294, "28 29 30 31"),
    (411, 414, "36"),
    (411, 438, "38"),
    (317, 270, "27b 27c"),
)


def printed(pdf, side, mode="valid"):
    if side == 1:
        if mode not in ("state", "broken"):
            text(pdf, 70, 50, "1040-V" if mode == "voucher" else "1040")
        text(pdf, 153, 54, "Individual")
        text(pdf, 200, 54, "Income")
        text(pdf, 232, 54, "Tax")
        text(pdf, 263, 54, "Return")
        text(pdf, 323, 50, "2021")
        if mode == "ambiguous":
            text(pdf, 323, 51, "2022")
    else:
        text(pdf, 65, 32, "1040")
        text(pdf, 87, 32, "(2021)")
        text(pdf, 559, 32, "Page")
        text(pdf, 572, 31, "2")

    if mode == "state":
        text(pdf, 70, 50, "State")
        pdf.showPage()
        return
    pdf.setLineWidth(0.25)
    for left, first, lines in (FRONT if side == 1 else BACK):
        for i, line in enumerate(lines.split()):
            y = first + 12 * i
            if not (mode == "missing" and line in ("3a", "27c")):
                label = "8" if mode == "wrong" and line == "9" else line
                text(pdf, left-11, y+2, label)
                if mode == "duplicate" and line == "19":
                    text(pdf, left-8.5, y+1, label)
            if mode != "text-only":
                edge = 792-y-6 - (0.5 if side == 1 else 0)
                if mode == "moved" and line in ("5a", "33"):
                    edge -= 2
                if mode == "double" and line == "1":
                    pdf.line(left, edge+2, left+72, edge+2)
                pdf.line(left, edge, left+72, edge)
                if not (mode == "no-column" and line == "26"):
                    pdf.line(left, edge, left, edge+12)
    # Deliberately position adjacent entries independently of the label table.
    if side == 1:
        text(pdf, 552, 342, "1200")
        text(pdf, 552, 354, "0")
        text(pdf, 315, 354, "19")
        text(pdf, 315, 366, "20")
        text(pdf, 452, 474, "14")
        text(pdf, 452, 486, "15")
        text(pdf, 552, 498, "(29)")
        pdf.rect(542, 792-378-1, 6, 1, stroke=0, fill=1)
        text(pdf, 535, 534, "1")
        text(pdf, 555, 534, "2")
    else:
        text(pdf, 553, 42, "4")
        text(pdf, 553, 54, "5")
        text(pdf, 451, 222, "6")
        text(pdf, 361, 270, "7")
        text(pdf, 361, 282, "8")
        text(pdf, 451, 294, "9")
        text(pdf, 553, 342, "10")
        text(pdf, 553, 354, "11")
        text(pdf, 452, 438, "12")
    pdf.showPage()


def check(directory):
    path = directory / "alternate-2021.pdf"
    pdf = Canvas(str(path), pagesize=(612, 792))
    printed(pdf, 1)
    printed(pdf, 2)
    pdf.save()
    result = extract(str(path))
    assert [(p["year"], p["side"]) for p in result["selected"]] == [(2021, 1), (2021, 2)], "Alternate 2021 grid missed"
    assert result["boundaries"] == [1]
    front, back = (p["values"] for p in result["selected"])
    expected = {line: "blank" for _, _, labels in FRONT for line in labels.split()}
    expected.update({"1": 1200, "2b": 0, "2a": 19, "3a": 20, "4b": "unknown",
                     "12a": 14, "12b": 15, "12c": -29, "15": "unknown"})
    assert front == expected, front
    expected = {line: "blank" for _, _, labels in BACK for line in labels.split()}
    expected.update({"16": 4, "17": 5, "27a": 6, "27b": 7, "27c": 8, "28": 9,
                     "32": 10, "33": 11, "38": 12})
    assert back == expected, back

    damaged = directory / "alternate-2021-invalid.pdf"
    pdf = Canvas(str(damaged), pagesize=(612, 792))
    page(pdf, "2021", 1)
    page(pdf, "2021", 2)
    for mode in ("missing", "wrong", "text-only", "moved", "double", "ambiguous", "voucher"):
        printed(pdf, 1, mode)
    for mode in ("missing", "duplicate", "no-column", "moved"):
        printed(pdf, 2, mode)
    pdf.save()
    result = extract(str(damaged))
    assert [p["page"] for p in result["selected"]] == [1, 2], "Unexpected alternate or lost standard form"
    assert 3 in result["boundaries"], "A damaged first page must still separate copies"

    mixed = directory / "alternate-2021-mixed.pdf"
    pdf = Canvas(str(mixed), pagesize=(612, 792))
    printed(pdf, 1)
    printed(pdf, 1, "state")
    printed(pdf, 2)
    printed(pdf, 1, "broken")
    printed(pdf, 2)
    pdf.save()
    result = extract(str(mixed))
    assert [p["page"] for p in result["selected"]] == [1, 3, 5]
    assert result["boundaries"] == [1, 4], "An unrelated title must not split a packet"


if __name__ == "__main__":
    check(Path(sys.argv[1]))
