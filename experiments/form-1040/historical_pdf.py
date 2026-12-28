"""Edition-specific geometry for the long Form 1040, 2010 through 2022."""
import json
import re
from pathlib import Path

LAYOUTS = json.loads(Path(__file__).with_name("historical-layouts.json").read_text())


def header(words, year, side):
    def near(token, x, y):
        return any(text == token and abs(cx-x) <= 8 and abs(cy-y) <= 5 for text, cx, cy in words)

    if side == 2:
        y = 41 if year <= "2013" else 29
        return near("1040", 62, y) and near(year, 80, y) and near("2", 573, y)

    if year <= "2017":
        return near("1040", 75, 44) and near("individual", 160, 52) and near(year, 331, 47)
    return near("1040", 68, 45) and near("individual", 149, 52) and near(year, 324, 47)


def historical_boxes(words, year, side, columns, offset=0):
    boxes = []
    for column, labels in columns.items():
        left = int(column)
        for line, y in labels.items():
            y += offset
            # Printed line numbers sit eleven points before their boxes.
            anchored = sum(text == line and abs(cx-(left-11)) <= 4 and abs(cy-y) <= 3
                           for text, cx, cy in words) == 1
            right = left + 72
            if year <= "2018":
                # The estimated-tax election is on a shorter row below bank details.
                applied = "75" if year <= "2013" else "77" if year <= "2017" else "21"
                radius = 5 if side == 2 and line == applied else 6
                right = (right, left + (93 if left == 245 else 94), radius)
            boxes.append((line, left, right, y, anchored))
    return boxes


def combined_2018(words, rasterize):
    # Some letter sheets stack the two short printed sides. The upper side
    # has no amount fields. Return only the front if the lower side is uncertain.
    if rasterize is None:
        return []
    offset = 387
    expected = (("1040", 68, 45), ("2018", 324, 47), ("form", 44, 416),
                ("1040", 62, 416), ("2018", 81, 416), ("page", 560, 417), ("2", 573, 415))
    for token, x, y in expected:
        matches = [text.lower().strip("()") for text, cx, cy in words
                   if abs(cx-x) <= 6 and abs(cy-y) <= 4]
        if matches != [token]:
            return []
    columns = LAYOUTS["2018"]["1040"][1]
    boxes = historical_boxes(words, "2018", 2, columns, offset)
    if not all(box[-1] for box in boxes):
        return []

    # Verify all 21 horizontal rules in the main amount column, with no
    # adjacent competing alignment. One-pixel rules can fall on either side.
    pixels = rasterize()

    def rule(row):
        start = row * 1224 + 975
        return sum(pixel < 170 for pixel in pixels[start:start+125]) >= 112

    for center in columns["482"].values():
        edge = 2 * (center + offset + 6)
        if not (rule(edge-1) or rule(edge)) or rule(edge-2) or rule(edge+1):
            return []
    return boxes


def historical_candidates(words, number, boundaries, rasterize=None):
    top = [(text.lower().strip("()"), x, y) for text, x, y in words if y < 70]
    years = {text for text, _, _ in top if text in LAYOUTS}
    for year in years:
        for side, columns in enumerate(LAYOUTS[year]["1040"], 1):
            if not header(top, year, side):
                continue
            # The 2018 front has no numbered amounts. Verify the layout using
            # three printed section labels, never a name or personal entry.
            if year == "2018" and side == 1:
                boundaries.append(number)
                sections = (("filing", 50, 66), ("dependents", 63, 210), ("sign", 49, 283))
                if all(any(text.lower() == label and abs(cx-x) <= 8 and abs(cy-y) <= 4
                           for text, cx, cy in words) for label, x, y in sections):
                    yield year, "1040", side, combined_2018(words, rasterize)
                continue
            boxes = historical_boxes(words, year, side, columns)
            count = sum(box[-1] for box in boxes)
            if side == 1 and count:
                boundaries.append(number)
            if count >= 0.8 * len(boxes):
                yield year, "1040", side, boxes


def whole_dollar_columns(words, pixels, boxes, page):
    """Return only corroborated (column, row) pairs for single-box printing."""
    # Retain the full text extents here. A midpoint alone cannot distinguish
    # a wide token spanning the divider from one printed only in cents.
    bounds = [(float(w.get("xMin")), float(w.get("xMax"))) for w in page if w.text]
    candidates = set()
    spanning = []
    divided = set()
    for _, left, (divider, end, radius), y, anchored in boxes:
        rows = range(2*(y-radius)+2, 2*(y+radius)-2)

        def vertical(x):
            return any(sum(pixels[row*1224+i] < 170 for row in rows) >= len(rows)-2
                       for i in range(2*x-3, 2*x+4))

        if vertical(divider):
            divided.add(left)
        if not anchored or left in divided:
            continue
        parts = [(s, lo, hi) for (s, cx, cy), (lo, hi) in zip(words, bounds)
                 if left <= cx <= end and abs(cy-y) < radius - 0.4]
        if len(parts) != 1:
            continue
        text, lo, hi = parts[0]
        # Require explicit whole-dollar punctuation and right justification.
        # Bare digits in the cents column remain ambiguous even on this page.
        if not (re.fullmatch(r"[-−]?(?:[0-9]{1,12}|[0-9]{1,3}(?:,[0-9]{3}){1,3})\.", text)
                and left < lo and 1 <= end-hi <= 7):
            continue
        if not vertical(left):
            continue
        # The full-width lower rule and both ends of the printed token must
        # be visible. Unexplained ink could be another amount without text.
        if not any(sum(p < 170 for p in pixels[row*1224+2*left:row*1224+2*end]) >= 160
                   for row in range(2*(y+radius)-2, 2*(y+radius)+2)):
            continue
        ink = [x/2 for x in range(2*left+4, 2*end-4)
               if any(pixels[row*1224+x] < 170 for row in rows)]
        if not ink or not lo-1 <= ink[0] <= lo+4 or not hi-4 <= ink[-1] <= hi+1:
            continue
        candidates.add((left, y))
        if lo < divider-1 and ink[0] < divider:
            spanning.append((left, y))

    # Require multiple distinct rows on this page plus a wide example in
    # each column. A genuine divider anywhere vetoes its entire column.
    if len({y for left, y in spanning if left not in divided}) < 3:
        return set()
    columns = {left for left, y in spanning} - divided
    return {(left, y) for left, y in candidates if left in columns}


def historical_amount(words, pixels, left, right, y, amount, whole=None):
    if isinstance(right, int):
        return amount(words, pixels, left, right, y)

    # On 2010 line 76 the label arrow's bounding box extends into the
    # dollars column. Ignore only that token. Still check all visible ink.
    if left == 482 and y == 570:
        words = [(s, x, cy) for s, x, cy in words
                 if not (s == "▶" and abs(x-485) < 1 and abs(cy-y) < 1)]
    divider, end, radius = right
    if whole and (left, y) in whole:
        return amount(words, pixels, left, end, y, radius)
    dollars = amount(words, pixels, left, divider, y, radius)
    cents = amount(words, pixels, divider, end, y, radius)
    if cents == "blank":
        return dollars
    # A separate cents field is only usable if it explicitly prints zero
    # beside a whole-dollar entry. Never concatenate split numbers or round.
    if cents == 0 and isinstance(dollars, int):
        tokens = [text for text, cx, cy in words if divider <= cx <= end and abs(cy-y) < radius - 0.4]
        if tokens in (["0"], ["00"]):
            return dollars
    return "unknown"
