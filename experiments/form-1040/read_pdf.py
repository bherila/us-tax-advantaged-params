"""Local Poppler adapter. Emit only supported form identities and amount observations."""
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from threading import Timer

from alternate_2021 import alternate_2021, alternate_amount
from historical_pdf import historical_amount, historical_candidates, whole_dollar_columns

# Literal C0 controls forbidden by XML 1.0. Tabs, newlines and carriage returns are valid.
FORBIDDEN = re.compile(rb"[\x00-\x08\x0b\x0c\x0e-\x1f]")
MAX_PAGES = 500
MAX_PDF_BYTES = 25 * 1024 * 1024
MAX_BBOX_BYTES = 96 * 1024 * 1024
LAYOUTS = json.loads(Path(__file__).with_name("pdf-layouts.json").read_text())
# Center of the printed label, right edge of the amount box (letter page points).
COLUMNS = {252: (241, 324), 410: (400, 482), 414: (400, 478), 504: (493, 576)}


def run(args):
    return subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          check=True, timeout=60).stdout


def bbox_pages(stream):
    # Parse incrementally. Limit both the stream and the size of a single page's tree.
    parser = ET.XMLPullParser(events=("end",))
    total = pages = words = 0
    while chunk := stream.read(65536):
        total += len(chunk)
        if total > MAX_BBOX_BYTES:
            raise ValueError("text layer too large")
        # These single-byte controls can occur in Poppler words. Never delete
        # them: joining two digits or restoring a broken label invents evidence.
        parser.feed(FORBIDDEN.sub(b"\xef\xbf\xbd", chunk))
        for _, element in parser.read_events():
            tag = element.tag.rsplit("}", 1)[-1]
            if tag == "word":
                words += 1
                if words > 20000:
                    raise ValueError("page too dense")
            elif tag == "page":
                pages += 1
                if pages > MAX_PAGES:
                    raise ValueError("too many pages")
                yield element
                element.clear()
                words = 0
    parser.close()


def tokens(page):
    for word in page:
        if word.text:
            x, y, right, bottom = (float(word.get(k)) for k in ("xMin", "yMin", "xMax", "yMax"))
            yield word.text, (x + right) / 2, (y + bottom) / 2


def header(words, year, form, side):
    def near(value, x, y):
        return any(text.lower().strip("()") == value and abs(cx-x) <= 8 and abs(cy-y) <= 5
                   for text, cx, cy in words if cy < 70)

    if form == "1040":
        if side == 1:
            y = 36 if int(year) >= 2025 else 47
            return near("1040", 67, y) and near("individual", 149, y+5) and near(year, 324, y)
        return near("1040", 62, 30) and near(year, 81, 30) and near("2", 573, 29)
    number = form.split("_")[1].replace("1a", "1-a")
    if side == 1:
        return (near("schedule", 64, 41) and near(number, 98, 41)
                and near("1040", 77, 52) and near(year, 533, 58))
    return (near("schedule", 51, 41) and near(number, 69, 41) and near("1040", 105, 41)
            and near(year, 125, 41) and near(str(side), 573, 41))


def locate(words, columns):
    for column, labels in columns.items():
        # Schedule 1-A labels the rows of its tables at the left. "504@53" is the amount
        # box at 504 with its label centered at 53. 2025 prints only the row's letter.
        box, _, row = column.partition("@")
        left = int(box)
        anchor, right = COLUMNS[left]
        for line, y in labels.items():
            tags, x = ((line, line[-1]), int(row)) if row else ((line,), anchor)
            matches = [cy for text, cx, cy in words if text in tags and abs(cx-x) <= 4 and abs(cy-y) <= 3]
            yield line, left, right, y, len(matches) == 1


def raster(path, number):
    # Fixed-size output, one selected page at a time. No page image is written to disk.
    data = run(["pdftoppm", "-gray", "-singlefile", "-scale-to-x", "1224", "-scale-to-y",
                "1584", "-f", str(number), "-l", str(number), path])
    if not data.startswith(b"P5\n1224 1584\n255\n") or len(data) != 1224 * 1584 + 17:
        raise ValueError("unexpected raster")
    return memoryview(data)[17:]


def amount(words, pixels, left, right, y, half_height=6):
    # At two pixels per point, a standard 12-point row spans 24 pixels.
    # Exclude only the one-pixel rules. The narrow loss columns already
    # place the preprinted parentheses outside their entry area.
    start, stop = 2 * left + 1, 2 * right - 1
    ink = any(min(pixels[row*1224 + start:row*1224 + stop]) < 170
              for row in range(2*(y - half_height) + 1, 2*(y + half_height) - 1))
    parts = sorted((cx, text) for text, cx, cy in words
                   if left <= cx <= right and abs(cy-y) < half_height - 0.4)
    if not parts:
        return "unknown" if ink else "blank"
    if not ink:
        return "unknown"
    text = "".join(value for _, value in parts).replace("−", "-")
    # A sign, currency symbol or closing parenthesis may be a separate word.
    # Never join adjacent numbers or round a fractional amount.
    if sum(bool(re.search(r"[0-9]", v)) for _, v in parts) != 1:
        return "unknown"
    negative = text.startswith("(") and text.endswith(")")
    if negative:
        text = text[1:-1]
    elif text.startswith("-"):
        negative, text = True, text[1:]
    if not re.fullmatch(r"\$?(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.|\.00)?", text):
        return "unknown"
    digits = text.lstrip("$").replace(",", "").split(".")[0]
    if len(digits) > 12:
        return "unknown"
    return -int(digits) if negative or left == 414 else int(digits)


def extract(path):
    source = Path(path)
    if not source.is_file() or source.stat().st_size > MAX_PDF_BYTES:
        raise ValueError("invalid PDF size")
    args = ["pdftotext", "-bbox", "-enc", "UTF-8", "-l", str(MAX_PAGES + 1), path, "-"]
    with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as process:
        timer = Timer(60, process.kill)
        timer.start()
        try:
            result = read_pages(path, bbox_pages(process.stdout))
            if process.wait() != 0:
                raise ValueError("text extraction failed")
            return result
        finally:
            timer.cancel()
            if process.poll() is None:
                process.kill()


def translated_offset(pixels, columns):
    # Require a unique alignment of the printed rules as well as the text.
    # At 144 dpi a thin lower border can occupy either adjacent pixel.
    centers = [y for column, labels in columns.items() if column.partition("@")[0] == "504"
               for y in labels.values()]
    if len(centers) < 2:
        return None

    def rule(row):
        start = row * 1224 + 1016
        return sum(p < 170 for p in pixels[start:start+128]) >= 115

    offsets = []
    for offset in range(-5, 6):
        edges = [2 * (y + 6 + offset) for y in centers]
        if sum(rule(edge-1) or rule(edge) for edge in edges) >= 0.6 * len(edges):
            offsets.append(offset)
    return offsets[0] if len(offsets) == 1 else None


def read_pages(path, pages):
    number = 0
    selected = []
    boundaries = []
    for number, page in enumerate(pages, start=1):
        words = list(tokens(page))
        if abs(float(page.get("width")) - 612) > 0.5 or abs(float(page.get("height")) - 792) > 0.5:
            continue
        pixels = None

        def page_pixels():
            nonlocal pixels
            if pixels is None:
                pixels = raster(path, number)
            return pixels

        candidates = list(historical_candidates(words, number, boundaries, page_pixels))
        candidates.extend(alternate_2021(words, number, boundaries, page_pixels))
        years = {text.strip("()") for text, _, y in words if y < 75}
        for year, forms in LAYOUTS.items():
            if year not in years:
                continue
            for form, maps in forms.items():
                for side, columns in enumerate(maps, 1):
                    # Try standard placement first. For a shifted printout,
                    # use the text only to nominate a page for rasterization.
                    for trial in (0, -4, 4):
                        adjusted = [(s, x, y-trial) for s, x, y in words] if trial else words
                        if not header(adjusted, year, form, side):
                            continue
                        boxes = list(locate(adjusted, columns))
                        anchors = sum(box[-1] for box in boxes)
                        if form == "1040" and side == 1 and anchors and number not in boundaries:
                            boundaries.append(number)
                        if anchors < 0.8 * len(boxes):
                            continue
                        if trial:
                            offset = translated_offset(page_pixels(), columns)
                            if not offset:
                                break
                            adjusted = [(s, x, y-offset) for s, x, y in words]
                            boxes = [(k, l, r, y+offset, ok) for k, l, r, y, ok in locate(adjusted, columns)]
                            if not header(adjusted, year, form, side) or sum(b[-1] for b in boxes) < 0.8 * len(boxes):
                                break
                        candidates.append((year, form, side, boxes))
                        break
        if len(candidates) == 1:
            year, form, side, boxes = candidates[0]
            pixels = page_pixels()
            whole = whole_dollar_columns(words, pixels, boxes, page) if int(year) <= 2018 else None
            values = {}
            for key, left, right, y, anchored in boxes:
                if not anchored:
                    values[key] = "unknown"
                elif year == "2021" and isinstance(right, tuple):
                    values[key] = alternate_amount(words, pixels, left, right, y, amount)
                elif int(year) < 2023:
                    values[key] = historical_amount(words, pixels, left, right, y, amount, whole)
                else:
                    values[key] = amount(words, pixels, left, right, y)
            selected.append(dict(page=number, year=int(year), form=form, side=side, values=values))
    if not number:
        raise ValueError("no pages")
    return dict(pages=number, selected=selected, boundaries=boundaries)


if __name__ == "__main__":
    try:
        print(json.dumps(extract(str(Path(sys.argv[1]).resolve()))))
    except (OSError, ET.ParseError, ValueError, subprocess.SubprocessError):
        sys.exit("Unable to read PDF. Check the file and Poppler installation.")
