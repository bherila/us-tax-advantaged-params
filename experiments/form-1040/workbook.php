<?php
declare(strict_types=1);

namespace FormPilot;

use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

/** A range is safe only for a consecutive run of operands, in reference order. */
function ranges(array $refs): string
{
    $parts = [];
    foreach ($refs as $index => $ref) {
        if ($index === 0 || $ref !== $refs[$index - 1] + 1) {
            $start = $ref;
        }
        if (($refs[$index + 1] ?? null) !== $ref + 1) {
            $parts[] = 'D'.($start + 3).($ref === $start ? '' : ':D'.($ref + 3));
        }
    }
    return implode(',', $parts);
}

/** Check raw entries even after a paste, which can bypass Excel data validation. */
function inputCheck(int $row): string
{
    $c = "C$row";
    $valid = "AND(ABS($c)<=1000000000000,INT($c)=$c)";
    $status = "OR($c=\"blank\",$c=\"unknown\",$c=\"unsupported\",$c=\"inapplicable\")";
    return "=IFERROR(IF(ISBLANK($c),\"unknown\",IF(ISNUMBER($c),IF($valid,\"OK\",\"invalid_input\"),"
        ."IF($status,LOWER($c),\"invalid_input\"))),\"invalid_input\")";
}

/** Return the amount and its check separately so arithmetic stays visible in the formula bar. */
function formulas(string $op, array $refs, int $row): array
{
    $cells = array_map(fn ($index) => 'D'.($index + 3), $refs);
    if ($op === 'copy') {
        return ["=$cells[0]", '=G'.($refs[0] + 3)];
    }
    $args = ranges($refs);
    $check = $op === 'input' ? inputCheck($row) : "=IF(COUNT($args)=".count($cells).",\"OK\",\"unknown\")";
    $expression = match ($op) {
        'input' => "ROUND(C$row/100,0)",
        'sum' => "SUM($args)",
        'subtract' => "$cells[0]-$cells[1]",
        'positive_difference' => "MAX(0,$cells[0]-$cells[1])",
    };
    return ["=IF(G$row=\"OK\",$expression,G$row)", $check];
}

function addSheet(Spreadsheet $book, int $year, string $revision, array $inputs, ?array $snapshot = null): Worksheet
{
    $rows = lookup($year, $revision) ?? throw new \InvalidArgumentException('unsupported_edition');
    $frozen = $snapshot !== null;
    $result = $snapshot ?? evaluate($year, $revision, $inputs);
    if (is_string($result)) {
        throw new \InvalidArgumentException($result);
    }
    if (count($rows) !== count($result)) {
        throw new \InvalidArgumentException('invalid_snapshot');
    }
    $sheet = $book->createSheet();
    $sheet->setTitle("$year ".($frozen ? 'Snapshot' : 'Live').' '.$book->getSheetCount());
    $sheet->mergeCells('A1:G1')->setCellValue('A1', "$year   /   Form 1040   •   Synthetic ".($frozen ? 'snapshot' : 'example   •   Edit blue cells in cents'));
    $sheet->fromArray(['Line', 'Concept', 'Input (¢)', 'Amount ($)', 'Baseline ($)', 'Change ($)', 'Check'], null, 'A2');
    $sheet->getStyle('A1:G2')->getFont()->setBold(true)->getColor()->setRGB('FFFFFF');
    $sheet->getStyle('A1:G2')->getFill()->setFillType('solid')->getStartColor()->setRGB('145656');
    $sheet->getRowDimension(1)->setRowHeight(25);
    $sheet->freezePane('C3');
    foreach (['A' => 10, 'B' => 43, 'C' => 20, 'D' => 20, 'E' => 20, 'F' => 17, 'G' => 20] as $column => $width) {
        $sheet->getColumnDimension($column)->setWidth($width);
    }
    foreach ($rows as $i => [$line, $key, $op, $refs]) {
        $row = $i + 3;
        $value = $result[$i][2] ?? null;
        if (($result[$i][0] ?? null) !== $line || ($result[$i][1] ?? null) !== $key ||
            !(is_int($value) || in_array($value, ['unknown', 'blank', 'unsupported', 'inapplicable'], true))) {
            throw new \InvalidArgumentException('invalid_snapshot');
        }
        $sheet->setCellValueExplicit("A$row", $line, 's');
        $sheet->setCellValue("B$row", ucfirst(str_replace('_', ' ', $key)));
        if ($op === 'input' && !$frozen) {
            $sheet->setCellValue("C$row", $inputs[$key] ?? null);
            $sheet->getStyle("C$row")->getFill()->setFillType('solid')->getStartColor()->setRGB('DEF0FF');
        }
        if ($frozen) {
            $sheet->setCellValue("D$row", $value);
            $sheet->setCellValue("G$row", 'Frozen');
        } else {
            [$amount, $check] = formulas($op, $refs, $row);
            $sheet->setCellValue("D$row", $amount);
            $sheet->setCellValue("G$row", $check);
        }
        $sheet->setCellValue("E$row", $value);
        if (!$frozen) {
            $sheet->setCellValue("F$row", "=IF(COUNT(D$row,E$row)=2,D$row-E$row,\"\")");
        }
    }
    $sheet->getStyle('C3:F'.$sheet->getHighestRow())->getNumberFormat()->setFormatCode('#,##0;[Red](#,##0);0');
    return $sheet;
}
