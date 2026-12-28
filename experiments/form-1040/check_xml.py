"""Synthetic corrupt Poppler text. Keep malformed markup fatal and damaged amounts unknown."""
from io import BytesIO
from unittest import TestCase, main
from unittest.mock import patch
from xml.etree.ElementTree import ParseError

import read_pdf as reader


def word(x, y, value):
    return f'<word xMin="{x}" xMax="{x}" yMin="{y}" yMax="{y}">'.encode() + value + b'</word>'


class XmlTests(TestCase):
    def test_damaged_words_do_not_join_digits_or_drop_other_pages(self):
        page = b'<page width="612" height="792">'
        header = word(67, 36, b"1040") + word(149, 41, b"Individual") + word(324, 36, b"2025")
        labels = b"".join(word(reader.COLUMNS[int(column)][0], y, label.encode())
                          for column, rows in reader.LAYOUTS["2025"]["1040"][0].items()
                          for label, y in rows.items())
        labels = labels.replace(b">1b<", b">1\x0bb<")
        words = header + labels + word(550, 456, b"1\x012") + word(550, 468, b"100") + word(550, 480, b"25")
        xml = b'<doc>' + page + word(50, 30, b"unrelated\x1ftext") + b'</page>' + page + words + b'</page></doc>'
        with patch.object(reader, 'raster', return_value=bytes(1224 * 1584)):
            result = reader.read_pages("sample.pdf", reader.bbox_pages(BytesIO(xml)))
        self.assertEqual([p["page"] for p in result["selected"]], [2])
        values = result["selected"][0]["values"]
        self.assertEqual([values[k] for k in ("1a", "1b", "1c")], ["unknown", "unknown", 25])

    def test_chunk_boundary_and_valid_whitespace(self):
        start = b'<doc><page><word>'
        for split in (65535, 65536):
            xml = start + b" " * (split-len(start)-1) + b"1\x002\t3\n4</word></page></doc>"
            text = [page[0].text.strip() for page in reader.bbox_pages(BytesIO(xml))]
            self.assertEqual(text, ["1\ufffd2\t3\n4"])

    def test_invalid_markup_is_never_repaired(self):
        for xml in [b"<doc><word>1\x012</bad></doc>", b"<doc>\xff</doc>", b"<doc><pa\x01ge/></doc>"]:
            with self.assertRaises(ParseError):
                list(reader.bbox_pages(BytesIO(xml)))


if __name__ == '__main__':
    main()
