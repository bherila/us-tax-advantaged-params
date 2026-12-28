<?php
declare(strict_types=1);

namespace FormPilot;

use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Conditional;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

/** A range is safe only for a consecutive run of operands, in reference order. */
function ranges(array $refs): array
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
    return $parts;
}

/** Check raw entries even after a paste, which can bypass Excel data validation. */
function inputCheck(int $row, bool $nonnegative): string
{
    $c = "C$row";
    $minimum = $nonnegative ? '0' : '-1000000000000';
    $valid = "AND($c>=$minimum,$c<=1000000000000,INT($c)=$c)";
    $status = "OR($c=\"blank\",$c=\"unknown\",$c=\"unsupported\",$c=\"inapplicable\")";
    return "=IFERROR(IF(ISBLANK($c),\"unknown\",IF(ISNUMBER($c),IF($valid,\"OK\",\"invalid_input\"),"
        ."IF($status,LOWER($c),\"invalid_input\"))),\"invalid_input\")";
}

/** Return the amount and its check separately so arithmetic stays visible in the formula bar. */
function formulas(array $rows, string $op, array $refs, int $row): array
{
    $cells = array_map(fn ($index) => 'D'.($index + 3), $refs);
    if ($op === 'copy') {
        return ["=$cells[0]", '=G'.($refs[0] + 3)];
    }
    // SUM ignores confirmed blanks. For subtraction use N only on inputs that can be blank.
    $ranges = ranges($refs);
    $args = implode(',', $ranges);
    $blanks = implode('', array_map(fn ($part) => str_contains($part, ':')
        ? "+COUNTIF($part,\"blank\")" : "+($part=\"blank\")", $ranges));
    foreach ($refs as $i => $ref) {
        if ($rows[$ref][3] === [] || $rows[$ref][2] === 'copy') {
            $cells[$i] = "N($cells[$i])";
        }
    }
    $ready = '"OK"';
    if ($op === 'allocated_remainder') {
        $available = "MAX(0,$cells[0]-$cells[1])";
        $ready = "IF($cells[2]>$available,\"invalid_allocation\",\"OK\")";
    }
    $check = $refs === [] ? inputCheck($row, $op === 'nonnegative_input')
        : "=IF(COUNT($args)$blanks=".count($cells).",$ready,\"unknown\")";
    $expression = match ($op) {
        'input', 'nonnegative_input' => "ROUND(C$row/100,0)",
        'sum' => "SUM($args)",
        'subtract' => "$cells[0]-$cells[1]",
        'positive_difference' => 'MAX(0,'.implode('+', array_slice($cells, 0, -1)).'-'.end($cells).')',
        'allocated_remainder' => "$available-$cells[2]",
    };
    return ["=IF(G$row=\"OK\",$expression,G$row)", $check];
}

/** Describe the operands with form line labels instead of spreadsheet addresses. */
function explain(array $rows, string $op, array $refs): string
{
    $lines = array_map(fn ($i) => $rows[$i][0], $refs);
    return match ($op) {
        'sum' => implode(' + ', $lines),
        'copy' => "Copy $lines[0]",
        'subtract' => "$lines[0] − $lines[1]",
        'positive_difference' => implode(' + ', array_slice($lines, 0, -1)).' − '.end($lines).', minimum 0',
        'allocated_remainder' => "Remainder of $lines[0] after $lines[1], then $lines[2]",
    };
}

function addSheet(Spreadsheet $book, array $sources, int $year, string $revision, array $inputs, ?array $snapshot = null): Worksheet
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
    $sheet->mergeCells('A1:H1')->setCellValue('A1', "$year   /   Form 1040   •   Synthetic ".($frozen ? 'snapshot' : 'example   •   Blue cells take cents   •   Type blank for no entry   •   Clear for unknown'));
    $sheet->fromArray(['Line', 'Concept', 'Input (¢)', 'Amount ($)', 'Baseline ($)', 'Change ($)', 'Check', 'Source or printed lines'], null, 'A2');
    $sheet->getStyle('A1:H2')->getFont()->setBold(true)->getColor()->setRGB('FFFFFF');
    $sheet->getStyle('A1:H2')->getFill()->setFillType('solid')->getStartColor()->setRGB('145656');
    $sheet->getRowDimension(1)->setRowHeight(25);
    $sheet->freezePane('C3');
    $sheet->setShowGridlines(false);
    $sheet->getSheetView()->setZoomScale(85);
    $sheet->getDefaultRowDimension()->setRowHeight(18);
    $sheet->getTabColor()->setRGB($frozen ? '64748B' : '145656');
    foreach (['A' => 10, 'B' => 43, 'C' => 20, 'D' => 20, 'E' => 20, 'F' => 17, 'G' => 23, 'H' => 54] as $column => $width) {
        $sheet->getColumnDimension($column)->setWidth($width);
    }
    foreach ($rows as $i => [$line, $key, $op, $refs]) {
        $row = $i + 3;
        $value = $result[$i][2] ?? null;
        if (($result[$i][0] ?? null) !== $line || ($result[$i][1] ?? null) !== $key ||
            !(is_int($value) || in_array($value, ['unknown', 'blank', 'unsupported', 'inapplicable', 'invalid_allocation'], true))) {
            throw new \InvalidArgumentException('invalid_snapshot');
        }
        $sheet->setCellValueExplicit("A$row", $line, 's');
        $sheet->setCellValue("B$row", ucfirst(str_replace('_', ' ', $key)));
        $note = $refs ? explain($rows, $op, $refs) : $sources[$key];
        $sheet->setCellValueExplicit("H$row", $note, 's');
        if ($refs) {
            $sheet->getStyle("A$row:H$row")->getFill()->setFillType('solid')->getStartColor()->setRGB('E2F4EF');
            $sheet->getStyle("A$row:D$row")->getFont()->setBold(true);
        }
        if (!$refs && !$frozen) {
            $sheet->setCellValue("C$row", $inputs[$key] ?? null);
            $sheet->getStyle("C$row")->getFill()->setFillType('solid')->getStartColor()->setRGB('DEF0FF');
        }
        if ($frozen) {
            $sheet->setCellValue("D$row", $value);
            $sheet->setCellValue("G$row", 'Frozen');
        } else {
            [$amount, $check] = formulas($rows, $op, $refs, $row);
            $sheet->setCellValue("D$row", $amount);
            $sheet->setCellValue("G$row", $check);
        }
        $sheet->setCellValue("E$row", $value);
        if (!$frozen) {
            $sheet->setCellValue("F$row", "=IF(COUNT(D$row,E$row)=2,D$row-E$row,\"\")");
        }
    }
    $end = $sheet->getHighestRow();
    $sheet->getStyle("H3:H$end")->getFont()->setSize(10)->getColor()->setRGB('324F60');
    $sheet->getStyle("G3:G$end")->getFont()->getColor()->setRGB('527373');
    if (!$frozen) {
        $attention = new Conditional();
        $attention->setConditionType(Conditional::CONDITION_EXPRESSION)->addCondition('AND($G3<>"OK",$G3<>"blank")');
        $attention->getStyle()->getFill()->setFillType('solid')->getEndColor()->setRGB('FDE7BD');
        $attention->getStyle()->getFont()->setBold(true)->getColor()->setRGB('8E3400');
        $sheet->getStyle("G3:G$end")->setConditionalStyles([$attention]);
    }
    $sheet->getStyle('C3:F'.$sheet->getHighestRow())->getNumberFormat()->setFormatCode('#,##0;[Red](#,##0);0');
    return $sheet;
}
