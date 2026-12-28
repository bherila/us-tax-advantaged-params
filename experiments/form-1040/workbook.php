<?php
declare(strict_types=1);

namespace FormPilot;

use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

/** Each reference points to a printed occurrence. No year or tax rule lives in the renderer. */
function formula(string $op, array $refs, int $row): string
{
    $cells = array_map(fn ($index) => 'D'.($index + 3), $refs);
    if ($op === 'input') {
        // Preserve explicit statuses. A cleared cell must never yield a numeric zero.
        $c = "C$row";
        return "=IF(ISNUMBER($c),IF(AND(ABS($c)<=1000000000000,INT($c)=$c),ROUND($c/100,0),\"invalid_input\"),"
            ."IF(ISBLANK($c),\"unknown\",IF(OR($c=\"blank\",$c=\"unknown\",$c=\"unsupported\",$c=\"inapplicable\"),$c,\"invalid_input\")))";
    }
    if ($op === 'copy') {
        return "=$cells[0]";
    }
    $args = implode(',', $cells);
    // SUM and N both read the text "blank" as zero. Any other status leaves the count short.
    $blanks = implode('', array_map(fn ($cell) => "+($cell=\"blank\")", $cells));
    $expression = match ($op) {
        'sum' => "SUM($args)",
        'subtract' => "N($cells[0])-N($cells[1])",
        'positive_difference' => "MAX(0,N($cells[0])-N($cells[1]))",
    };
    return "=IF(COUNT($args)$blanks=".count($cells).",$expression,\"unknown\")";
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
    $sheet->mergeCells('A1:F1')->setCellValue('A1', "$year   /   Form 1040   •   Synthetic ".($frozen ? 'snapshot' : 'example   •   Edit blue cells in cents'));
    $sheet->fromArray(['Line', 'Concept', 'Input (¢)', 'Amount ($)', 'Baseline ($)', 'Change ($)'], null, 'A2');
    $sheet->getStyle('A1:F2')->getFont()->setBold(true)->getColor()->setRGB('FFFFFF');
    $sheet->getStyle('A1:F2')->getFill()->setFillType('solid')->getStartColor()->setRGB('145656');
    $sheet->getRowDimension(1)->setRowHeight(25);
    $sheet->freezePane('C3');
    foreach (['A' => 10, 'B' => 43, 'C' => 20, 'D' => 20, 'E' => 20, 'F' => 17] as $column => $width) {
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
        $sheet->setCellValue("D$row", $frozen ? $value : formula($op, $refs, $row));
        $sheet->setCellValue("E$row", $value);
        if (!$frozen) {
            $sheet->setCellValue("F$row", "=IF(COUNT(D$row,E$row)=2,D$row-E$row,\"\")");
        }
    }
    $sheet->getStyle('C3:F'.$sheet->getHighestRow())->getNumberFormat()->setFormatCode('#,##0;[Red](#,##0);0');
    return $sheet;
}
