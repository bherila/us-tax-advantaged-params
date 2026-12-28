"""Section-specific print profile for the regular 2021 Form 1040."""
from historical_pdf import LAYOUTS


# Nominal column -> printed left rule. Unlike the line labels, the rules
# are at integral or half-point positions. Round into the amount box.
COLUMNS = {"504": 505, "252": 267, "410": 411, "317": 317}
FRONT = (("1040", 70, 50), ("individual", 153, 54), ("income", 200, 54),
         ("tax", 232, 54), ("return", 263, 54), ("2021", 323, 50))
BACK = (("1040", 65, 32), ("2021", 87, 32), ("page", 559, 32), ("2", 572, 31))


def rule(pixels, left, row):
    start = row * 1224 + left * 2 + 8
    return sum(p < 170 for p in pixels[start:start+128]) >= 115


def grid(pixels, left, y):
    # Verify the lower edge of every row and its left column divider.
    # A rule can occupy two adjacent pixels but cannot have a second alignment.
    edge = 2 * (y + 6)
    hits = [d for d in range(-4, 5) if rule(pixels, left, edge+d)]
    if not hits or hits[0] < -1 or hits[-1] > 1 or hits[-1]-hits[0] > 1:
        return False
    rows = range(2*y-9, 2*y+10)
    return any(sum(pixels[row*1224+x] < 170 for row in rows) >= 17
               for x in (2*left-1, 2*left))


def alternate_2021(words, number, boundaries, rasterize):
    top = [(text.lower().strip("()"), x, y) for text, x, y in words if y < 65]

    def matches(token, x, y):
        return [t for t, cx, cy in top if abs(cx-x) <= 4 and abs(cy-y) <= 3] == [token]

    front = [matches(*item) for item in FRONT]
    if sum(front) >= 4:
        # The title alone is shared by state returns. If the form number is
        # damaged, require the year and distinctive grid labels on both axes.
        if not front[0]:
            markers = (("1", 494, 344), ("2a", 256, 356), ("12c", 494, 500))
            if not front[-1] or not all(any(t == tag and abs(cx-x) <= 3 and abs(cy-y) <= 2
                                            for t, cx, cy in words) for tag, x, y in markers):
                return
        if number not in boundaries:
            boundaries.append(number)
        if not all(front):
            return
        side = 1
    elif all(matches(*item) for item in BACK):
        side = 2
    else:
        return

    boxes = []
    for column, labels in LAYOUTS["2021"]["1040"][side-1].items():
        left = COLUMNS[column]
        for label, standard in labels.items():
            # The front grid starts higher. On the reverse the extra space
            # begins between 27a and 27b, so a single translation is unsafe.
            y = standard - 18 if side == 1 else standard + (6 if standard >= 264 else 0)
            nearby = [t for t, cx, cy in words if abs(cx-(left-11)) <= 3 and abs(cy-(y+2)) <= 2]
            if nearby != [label]:
                return
            boxes.append((label, left, (left+72,), y, True))

    pixels = rasterize()
    if all(grid(pixels, left, y) for _, left, _, y, _ in boxes):
        yield "2021", "1040", side, boxes


def alternate_amount(words, pixels, left, bounds, y, amount):
    right, = bounds
    # Some rules extend one pixel into the standard crop. A rule alone
    # cannot corroborate a text-layer value or make a clear box nonempty.
    top = 2 * (y-6) + 1
    if rule(pixels, left, top):
        start, stop = left*2+1, right*2-1
        ink = any(min(pixels[row*1224+start:row*1224+stop]) < 170
                  for row in range(top+1, 2*(y+6)-1))
        if not ink:
            return "unknown" if any(left <= x <= right and abs(cy-y) < 6 for _, x, cy in words) else "blank"
    return amount(words, pixels, left, right, y)
