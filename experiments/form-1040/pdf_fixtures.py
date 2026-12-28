"""Build synthetic pages in a temporary directory. Requires ReportLab for tests only."""
import json
import sys
from pathlib import Path

from reportlab.pdfgen.canvas import Canvas

layouts = json.loads(Path(__file__).with_name("pdf-layouts.json").read_text())
pdf = Canvas(str(Path(sys.argv[1]) / "mixed.pdf"), pagesize=(612, 792))
pdf.setTitle("METADATA-CANARY")


def text(x, y, value):
    pdf.setFont("Helvetica", 6)
    pdf.drawCentredString(x, 790-y, value)


def number(x, y, value):
    pdf.setFont("Helvetica", 9)
    pdf.drawRightString(x, 789-y, value)


def page(year="2025", form="1040", side=1, mode="normal"):
    if mode != "state":
        if form == "1040":
            if side == 1:
                y = 36 if int(year) >= 2025 else 47
                text(67, y, "1040")
                text(149, y+5, "Individual")
                text(324, y, "2027" if mode == "unsupported" else year)
            else:
                text(62, 30, "1040")
                text(81, 30, year)
                text(573, 29, "2")
        else:
            name = form.split("_")[1].upper().replace("1A", "1-A")
            if side == 1:
                text(64, 41, "SCHEDULE")
                text(98, 41, name)
                text(77, 52, "1040")
                text(533, 58, year)
            else:
                text(51, 41, "Schedule")
                text(69, 41, name)
                text(105, 41, "1040")
                text(125, 41, year)
                text(573, 41, str(side))
    else:
        text(200, 45, "2025 State Individual Income Tax Return")
    if mode == "instructions":
        text(260, 96, "Filing instructions for Form 1040")
        number(570, 456, "999,999")
        pdf.showPage()
        return
    for column, labels in layouts[year][form][side-1].items():
        box, _, row = column.partition("@")
        for line, y in labels.items():
            if mode == "damaged" and y < 600:
                continue
            if mode == "unclear" and line == "1d":
                continue
            if row:
                text(int(row), y, line[-1] if year == "2025" else line)
            else:
                text({"252": 241, "410": 400, "414": 400, "504": 493}[box], y, line)
    if mode in ("first", "changed"):
        for y, value in [(456, "1,200." if mode == "first" else "1201"),
                         (564, "1200"), (696, "(10)"), (720, "8"),
                         (732, "1,198.00"), (744, "0"), (756, "1198")]:
            number(570, y, value)
    elif mode == "second":
        for y, value in [(42, "1197"), (102, "200"), (138, "200"), (150, "997")]:
            number(570, y, value)
    elif mode == "schedule":
        number(570, 216, "10")
        number(474, 300, "2")
        number(570, 648, "-2")
        number(570, 672, "8")
    elif mode == "edges":
        # Textless marks within half a point of the bottom, top, left and right rules.
        pdf.rect(549, 330.5, 10, 1, stroke=0, fill=1)  # 1a
        pdf.rect(549, 316.5, 10, 1, stroke=0, fill=1)  # 1c
        pdf.rect(504.5, 297, 1, 6, stroke=0, fill=1)  # 1d
        pdf.rect(574.5, 285, 1, 6, stroke=0, fill=1)  # 1e
        pdf.setLineWidth(0.25)
        pdf.rect(504, 318, 72, 12, stroke=1, fill=0)  # empty 1b between marked rows
        number(570, 516, "0")
    elif mode == "loss_edges":
        for y in (300, 336):
            text(412, y, "(")
            text(480, y, ")")
        pdf.rect(476.5, 489, 1, 6, stroke=0, fill=1)  # 8a inside the parentheses
    elif mode == "unclear":
        pdf.rect(549, 333, 10, 6, stroke=0, fill=1)
        number(570, 468, "11.25")
        number(570, 480, "bad")
        number(570, 492, "9")
        number(540, 504, "1")
        number(570, 504, "2")
        number(570, 516, "3")
    elif mode == "state":
        number(570, 456, "999,999")
    pdf.showPage()


def packet(copy):
    page(mode=copy)
    page(mode="state")
    page(side=2, mode="second")
    text(100, 42, "Form 1040-V 2025 Payment Voucher")
    number(570, 456, "999,999")
    pdf.showPage()
    page(form="schedule_1", mode="schedule")
    page(form="schedule_1", side=2)


page(mode="instructions")
page(mode="unsupported")
page(side=2)
packet("first")
packet("first")
packet("changed")
page(mode="unclear")
page(year="2024", side=2)
page()
page(side=2)
page(side=2)
page(mode="damaged")
page(side=2)
page(mode="edges")
page(side=2)
page(form="schedule_1", mode="loss_edges")
page(form="schedule_1", side=2)
pdf.save()

pdf = Canvas(str(Path(sys.argv[1]) / "templates.pdf"), pagesize=(612, 792))
for edition, forms in layouts.items():
    for code, sides in forms.items():
        for index in range(len(sides)):
            page(edition, code, index+1)
pdf.save()

pdf = Canvas(str(Path(sys.argv[1]) / "unsupported.pdf"), pagesize=(612, 792))
page(mode="unsupported")
pdf.save()

# Vertical print translations need both aligned labels and independent box rules.
pdf = Canvas(str(Path(sys.argv[1]) / "translated.pdf"), pagesize=(612, 792))
for offset, rules in [(5, False), (-4, True), (4, True)]:
    pdf.translate(0, -offset)
    if rules:
        pdf.setLineWidth(0.25)
        for center in layouts["2025"]["1040"][0]["504"].values():
            pdf.line(504, 786-center, 576, 786-center)
    page(mode="first")
pdf.save()
