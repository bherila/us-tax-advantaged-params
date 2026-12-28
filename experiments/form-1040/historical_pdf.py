"""Edition-specific geometry for the long Form 1040, 2010 through 2022."""
import json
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


def historical_candidates(words, number, boundaries):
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
                    yield year, "1040", side, []
                continue
            boxes = []
            for column, labels in columns.items():
                left = int(column)
                for line, y in labels.items():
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
            count = sum(box[-1] for box in boxes)
            if side == 1 and count:
                boundaries.append(number)
            if count >= 0.8 * len(boxes):
                yield year, "1040", side, boxes


def historical_amount(words, pixels, left, right, y, amount):
    if isinstance(right, int):
        return amount(words, pixels, left, right, y)

    # On 2010 line 76 the label arrow's bounding box extends into the
    # dollars column. Ignore only that token. Still check all visible ink.
    if left == 482 and y == 570:
        words = [(s, x, cy) for s, x, cy in words
                 if not (s == "▶" and abs(x-485) < 1 and abs(cy-y) < 1)]
    divider, end, radius = right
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
