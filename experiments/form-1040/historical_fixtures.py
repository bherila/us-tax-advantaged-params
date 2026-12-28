"""Synthetic long-form layouts and regression checks for the historical reader."""
import json
import sys
from pathlib import Path

from reportlab.pdfgen.canvas import Canvas

from historical_pdf import historical_amount
from read_pdf import amount, extract, raster

LAYOUTS = json.loads(Path(__file__).with_name("historical-layouts.json").read_text())


def text(pdf, x, y, value):
    pdf.setFont("Helvetica", 6)
    pdf.drawCentredString(x, 790-y, value)


def page(pdf, year, side, mode="blank"):
    if side == 1:
        x, title, date = (75, 160, 331) if year <= "2017" else (68, 149, 324)
        text(pdf, x, 44, "1040A" if mode == "short" else "1040")
        text(pdf, title, 52, "Individual")
        text(pdf, date, 47, year)
        if year == "2018":
            text(pdf, 50, 66, "Filing")
            text(pdf, 63, 210, "Dependents")
            text(pdf, 49, 283, "Sign")
    else:
        y = 41 if year <= "2013" else 29
        text(pdf, 62, y, "1040")
        text(pdf, 80, y, year)
        text(pdf, 573, y, "2")
    if mode == "instructions":
        text(pdf, 300, 150, "Form 1040 filing instructions")
        text(pdf, 511, 342, "9999")
        pdf.showPage()
        return

    for column, labels in LAYOUTS[year]["1040"][side-1].items():
        for line, y in labels.items():
            if mode == "split" and line == "10":
                continue
            left = int(column)
            text(pdf, left-11, y, line)
            if year <= "2018":
                pdf.setLineWidth(0.25)
                pdf.line(left+72, 786-y, left+72, 798-y)

    if mode == "split" and side == 1:
        # Positions independently transcribed from the 2010 edition.
        text(pdf, 524, 342, "1,200")
        text(pdf, 565, 342, "00")
        text(pdf, 524, 354, "35")
        text(pdf, 565, 354, "75")
        text(pdf, 450, 366, "00")
        text(pdf, 524, 378, "0")
        text(pdf, 410, 390, "9")
        pdf.rect(448, 402, 5, 1, stroke=0, fill=1)
        text(pdf, 524, 402, "99")
        text(pdf, 524, 426, "(20)")
    elif mode == "split":
        text(pdf, 410, 559, "5")
        text(pdf, 450, 559, "00")
        text(pdf, 524, 570, "2")
    pdf.showPage()


def check_templates(directory):
    path = directory / "historical.pdf"
    pdf = Canvas(str(path), pagesize=(612, 792))
    for year in LAYOUTS:
        page(pdf, year, 1)
        page(pdf, year, 2)
    pdf.save()
    result = extract(str(path))
    assert result["pages"] == 26
    assert [(p["year"], p["side"]) for p in result["selected"]] == [
        (year, side) for year in range(2010, 2023) for side in (1, 2)
    ]
    for p in result["selected"]:
        assert all(value == "blank" for value in p["values"].values()), (p["year"], p["side"])


def check_split(directory):
    path = directory / "split.pdf"
    pdf = Canvas(str(path), pagesize=(612, 792))
    page(pdf, "2010", 1, "short")
    page(pdf, "2010", 1, "instructions")
    page(pdf, "2010", 1, "split")
    text(pdf, 100, 40, "Form 1040-V 2010 Payment Voucher")
    text(pdf, 524, 570, "9999")
    pdf.showPage()
    page(pdf, "2010", 2, "split")
    pdf.save()
    result = extract(str(path))
    assert [p["page"] for p in result["selected"]] == [3, 5]
    first, second = (p["values"] for p in result["selected"])
    assert first["7"] == 1200 and first["9a"] == 0 and first["12"] == -20
    assert all(first[line] == "unknown" for line in ("8a", "8b", "9b", "10"))
    assert first["11"] == "blank" and second["75"] == 5 and second["76"] == 2
    # Simulate Poppler's position for the arrow beside the printed line 76 label.
    words = [("▶", 484.9, 569.6), ("2", 524, 570)]
    assert historical_amount(words, raster(str(path), 5), 482, (554, 576, 6), 570, amount) == 2


if __name__ == "__main__":
    check_templates(Path(sys.argv[1]))
    check_split(Path(sys.argv[1]))
