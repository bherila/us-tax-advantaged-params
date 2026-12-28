"""Synthetic two-up 2018 Form 1040 printouts. No real documents required."""
import sys
from pathlib import Path

from reportlab.pdfgen.canvas import Canvas

from historical_fixtures import page, text
from read_pdf import extract


# Printed page 2 coordinates on a single letter sheet, independent of the reader.
LABELS = {
    471: {
        "1": 429, "2b": 441, "3b": 453, "4b": 465, "5b": 477, "6": 489,
        "7": 507, "8": 519, "9": 531, "10": 543, "11": 567, "12": 579,
        "13": 591, "14": 603, "15": 615, "16": 627, "17": 651, "18": 663,
        "19": 675, "20a": 687, "22": 735,
    },
    234: {"2a": 441, "3a": 453, "4a": 465, "5a": 477},
    356: {"21": 724, "23": 747},
}


def combined(pdf, mode):
    if mode == "voucher":
        text(pdf, 68, 44, "1040-V")
        text(pdf, 149, 52, "Individual")
        text(pdf, 324, 47, "2018")
        text(pdf, 200, 78, "Payment Voucher")
    else:
        text(pdf, 68, 44, "1040")
        text(pdf, 149, 52, "Individual")
        text(pdf, 324, 47, "2018")
    text(pdf, 50, 66, "Filing")
    text(pdf, 63, 210, "Dependents")
    text(pdf, 49, 283, "Sign")
    text(pdf, 44, 416, "Form")
    text(pdf, 62, 416, "1040")
    text(pdf, 81, 416, "(2018)")
    text(pdf, 560, 417, "Page")
    if mode != "header":
        text(pdf, 573, 415, "2")
    if mode == "ambiguous":
        text(pdf, 81, 419, "(2019)")

    pdf.setLineWidth(0.25)
    for x, labels in LABELS.items():
        for line, y in labels.items():
            if mode != "anchors" or line != "10":
                text(pdf, x, y+1, line)
            if x == 471:
                edge = 792 - y - (8 if mode == "shifted" else 6)
                pdf.line(482, edge, 576, edge)
    # Exercise a corroborated whole-dollar column on the shifted geometry.
    pdf.line(482, 369, 482, 51)
    pdf.setFont("Courier", 10)
    for y in (429, 489, 507):
        pdf.drawRightString(572, 789-y, "100.")
    for y in (519, 543):
        pdf.drawRightString(572, 789-y, "50.")
    pdf.showPage()


def check(directory):
    path = directory / "combined-2018.pdf"
    pdf = Canvas(str(path), pagesize=(612, 792))
    for mode in ("valid", "header", "voucher", "anchors", "ambiguous"):
        combined(pdf, mode)
    page(pdf, "2018", 1)
    page(pdf, "2018", 2)
    pdf.save()

    pages = extract(str(path))["selected"]
    assert [(p["page"], p["side"]) for p in pages] == [(1, 1), (2, 1), (4, 1), (5, 1), (6, 1), (7, 2)]
    expected = {line: "blank" for labels in LABELS.values() for line in labels}
    expected.update({"1": 100, "6": 100, "7": 100, "8": 50, "10": 50})
    assert pages[0]["values"] == expected, "Both sides must map to one physical sheet"
    assert all(not p["values"] for p in pages[1:-1])
    assert len(pages[-1]["values"]) == 27

    shifted = directory / "shifted-grid-2018.pdf"
    pdf = Canvas(str(shifted), pagesize=(612, 792))
    combined(pdf, "shifted")
    pdf.save()
    assert extract(str(shifted))["selected"][0]["values"] == {}


if __name__ == "__main__":
    check(Path(sys.argv[1]))
