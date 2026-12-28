"""Synthetic print layouts with and without separate cents columns."""
import sys
from pathlib import Path

from reportlab.pdfgen.canvas import Canvas

from historical_fixtures import LAYOUTS, text
from read_pdf import extract


def page(pdf, mode):
    text(pdf, 75, 44, "1040")
    text(pdf, 160, 52, "Individual")
    text(pdf, 331, 47, "2017")
    pdf.setLineWidth(0.3)
    for column, lines in LAYOUTS["2017"]["1040"][0].items():
        left = int(column)
        for line, y in lines.items():
            if mode == "damaged" and line == "37":
                # One surviving divider on a row with a missing label.
                pdf.line(left+72, 798-y, left+72, 786-y)
            else:
                text(pdf, left-11, y, line)
            if mode != "unruled":
                pdf.line(left, 798-y, left, 786-y)
                pdf.line(left, 786-y, left+94, 786-y)
            if mode == "split" or (mode == "mixed" and left == 367):
                pdf.line(left+72, 798-y, left+72, 786-y)

    # Coordinates transcribed independently from the line map.
    pdf.setFont("Courier", 10)
    pdf.drawRightString(572, 434, "1,234.")  # 7, crossing the usual divider
    pdf.drawRightString(572, 422, "8.")      # 8a, entirely in the old cents column
    if mode == "sparse":
        # A third wide but invalid number cannot establish the page format.
        pdf.drawRightString(572, 398, "2,345.")
        pdf.drawRightString(572, 350, "1234567890123.")
    else:
        pdf.drawRightString(572, 398, "2,345.")  # 9a
        pdf.drawRightString(572, 350, "-3,456.")  # 12
        pdf.drawRightString(456, 410, "4,567.")  # 8b, second column
        pdf.drawRightString(456, 386, "0.")  # 9b
    if mode == "whole":
        pdf.drawRightString(572, 374, "25")  # cents-like, no trailing point
        pdf.drawRightString(572, 362, "1.50")
        pdf.drawRightString(546, 338, "7")
        pdf.drawRightString(572, 338, "25")
        pdf.drawRightString(572, 326, "2.")
        pdf.rect(525, 326, 6, 2, stroke=0, fill=1)  # unreadable dollars
        pdf.drawRightString(567, 314, "2.")  # misaligned
        pdf.drawRightString(335, 314, "8.")  # no wide entry in this column
    elif mode == "split":
        pdf.drawRightString(546, 374, "123")
        pdf.drawRightString(572, 374, "00")
        pdf.drawRightString(546, 362, "123")
        pdf.drawRightString(572, 362, "45")
    pdf.showPage()


def check(directory):
    path = directory / "whole-dollar.pdf"
    pdf = Canvas(str(path), pagesize=(612, 792))
    for mode in ("whole", "split", "unruled", "sparse", "mixed", "damaged"):
        page(pdf, mode)
    pdf.save()
    selected = extract(str(path))["selected"]
    whole, split, unruled, sparse, mixed, damaged = [p["values"] for p in selected]
    assert [whole[k] for k in ("7", "8a", "9a", "12", "8b", "9b")] == [1234, 8, 2345, -3456, 4567, 0]
    assert all(whole[k] == "unknown" for k in ("10", "11", "13", "14", "15b", "15a"))
    assert whole["16b"] == "blank"
    for values in (split, unruled, sparse, damaged):
        assert values["7"] == values["8a"] == "unknown"
    assert split["10"] == 123 and split["11"] == "unknown"
    assert mixed["8b"] == mixed["9b"] == "unknown"


if __name__ == "__main__":
    check(Path(sys.argv[1]))
