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
function inputCheck(int $row, string $op): string
{
    $c = "C$row";
    $minimum = $op === 'nonnegative_input' ? '0' : '-1000000000000';
    $maximum = $op === 'nonpositive_input' ? '0' : '1000000000000';
    $valid = "AND($c>=$minimum,$c<=$maximum,INT($c)=$c)";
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
        if ($rows[$ref][3] === [] || in_array($rows[$ref][2], ['copy', 'sum_or_supplied'], true)) {
            $cells[$i] = "N($cells[$i])";
        }
    }
    $ready = '"OK"';
    if ($op === 'allocated_remainder') {
        $available = "MAX(0,$cells[0]-$cells[1])";
        $ready = "IF($cells[2]>$available,\"invalid_allocation\",\"OK\")";
    }
    $check = $refs === [] ? inputCheck($row, $op)
        : "=IF(COUNT($args)$blanks=".count($cells).",$ready,\"unknown\")";
    $expression = match ($op) {
        'input', 'nonnegative_input', 'nonpositive_input' => "ROUND(C$row/100,0)",
        'sum', 'sum_or_supplied' => "SUM($args)",
        'subtract' => "$cells[0]-$cells[1]",
        'positive_difference' => 'MAX(0,'.implode('+', array_slice($cells, 0, -1)).'-'.end($cells).')',
        'allocated_remainder' => "$available-$cells[2]",
    };
    return ["=IF(G$row=\"OK\",$expression,G$row)", $check];
}

/** Take a total from column C. An entry on one of its parts would count that part twice. */
function suppliedTotal(array $refs, int $row): array
{
    $parts = str_replace('D', 'C', implode(',', ranges($refs)));
    $entries = "COUNTA($parts)".implode('', array_map(
        fn ($part) => "-COUNTIF($part,\"unknown\")", explode(',', $parts)));
    $check = substr(inputCheck($row, 'nonnegative_input'), 1);
    return ["=IF(G$row=\"OK\",ROUND(C$row/100,0),G$row)", "=IF($entries>0,\"invalid_input\",$check)"];
}

/** Describe the operands with form line labels instead of spreadsheet addresses. */
function explain(array $labels, string $op, array $refs): string
{
    $lines = array_map(fn ($i) => $labels[$i], $refs);
    return match ($op) {
        'sum', 'sum_or_supplied' => count($lines) > 8 && end($refs) - $refs[0] === count($refs) - 1
            ? "Sum $lines[0] through ".end($lines)." (listed rows)" : implode(' + ', $lines),
        'copy' => "Copy $lines[0]",
        'subtract' => "$lines[0] − $lines[1]",
        'positive_difference' => implode(' + ', array_slice($lines, 0, -1)).' − '.end($lines).', minimum 0',
        'allocated_remainder' => "Remainder of $lines[0] after $lines[1], then $lines[2]",
    };
}

/** Split the compiled order at the form boundary. Cross-form copies retain the source sheet and row. */
function addSheets(
    Spreadsheet $book, array $sources, int $year, string $revision, array $inputs,
    ?array $attachment = null, ?array $snapshot = null, array $reported = [],
): array {
    [$rows] = lookup($year, $revision, $attachment) ?? throw new \InvalidArgumentException('unsupported_edition');
    $result = $snapshot ?? evaluate($year, $revision, $inputs, $attachment);
    if (is_string($result)) {
        throw new \InvalidArgumentException($result);
    }
    if (count($rows) !== count($result)) {
        throw new \InvalidArgumentException('invalid_snapshot');
    }
    // Allocate every tab before writing links. A supporting form can depend on
    // the parent even when its tab precedes the parent in the exported book.
    $groups = [];
    $locations = [];
    foreach ($rows as $i => [$line]) {
        $form = str_contains($line, ':') ? explode(':', $line)[0] : 1040;
        $groups[$form][] = $i;
        $locations[$i] = [$form, count($groups[$form]) - 1];
    }
    $sheets = [];
    $names = [];
    foreach ($groups as $form => $indices) {
        $name = $form === 1040 ? 'Form 1040' : 'Schedule '.strtoupper(substr($form, strlen('schedule_')));
        if ($name === 'Schedule 1A') {
            $name = 'Schedule 1-A';
        }
        $names[$form] = $name;
        $title = "$year $name".($snapshot !== null ? ' Snapshot' : '');
        $sheet = $book->createSheet();
        $sheet->setTitle($book->sheetNameExists($title) ? $title.' '.$book->getSheetCount() : $title);
        $sheets[$form] = $sheet;
    }
    foreach ($groups as $form => $indices) {
        $local = $values = $links = [];
        foreach ($indices as $i) {
            [$line, $key, $op, $refs] = $rows[$i];
            foreach ($refs as $j => $ref) {
                [$source, $position] = $locations[$ref];
                if ($source !== $form) {
                    if ($op !== 'copy') {
                        throw new \LogicException('invalid transfer');
                    }
                    $label = explode(':', $rows[$ref][0], 2)[1] ?? $rows[$ref][0];
                    $links[$line] = [$sheets[$source]->getTitle(), $position + 3, $label];
                }
                $refs[$j] = $position;
            }
            $local[] = [$line, $key, $op, $refs];
            $values[] = $result[$i];
        }
        renderSheet($sheets[$form], $sources, $year, $names[$form], $inputs, $local,
            $values, $snapshot !== null, $links, $reported);
    }
    return array_values($sheets);
}

function renderSheet(
    Worksheet $sheet, array $sources, int $year, string $name, array $inputs,
    array $rows, array $result, bool $frozen, array $links, array $reported,
): void {
    $labels = array_map(fn ($row) => explode(':', $row[0], 2)[1] ?? $row[0], $rows);
    $reported = array_intersect_key($reported, array_flip(array_column($rows, 0)));
    $sheet->mergeCells('A1:H1')->setCellValue('A1', "$year   /   $name   •   Synthetic ".($frozen ? 'snapshot' : 'example   •   Blue cells take cents   •   Type blank for no entry   •   Clear for unknown'));
    if (!$frozen && $name === 'Schedule 1-A') {
        $sheet->setCellValue('A1', "$year   /   $name   •   Synthetic   •   Blue cells take cents   •   Supply caps, eligibility and phaseouts separately when inputs change");
    }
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
    if ($reported && !$frozen) {
        $sheet->fromArray(['Reported ($)', 'Comparison'], null, 'I2');
        $sheet->duplicateStyle($sheet->getStyle('H2'), 'I2:J2');
        $sheet->getColumnDimension('I')->setWidth(19);
        $sheet->getColumnDimension('J')->setWidth(19);
    }
    foreach ($rows as $i => [$line, $key, $op, $refs]) {
        $row = $i + 3;
        $value = $result[$i][2] ?? null;
        if (($result[$i][0] ?? null) !== $line || ($result[$i][1] ?? null) !== $key ||
            !(is_int($value) || in_array($value, ['unknown', 'blank', 'unsupported', 'inapplicable', 'invalid_allocation'], true))) {
            throw new \InvalidArgumentException('invalid_snapshot');
        }
        $sheet->setCellValueExplicit("A$row", $labels[$i], 's');
        $sheet->setCellValue("B$row", ucfirst(str_replace('_', ' ', $key)));
        $link = $links[$line] ?? null;
        $total = $op === 'sum_or_supplied' && ($inputs[$key] ?? 'unknown') !== 'unknown';
        $editable = $refs === [] || $total;
        $note = $link ? "From $link[0] • line $link[2]"
            : ($refs ? ($total ? 'Supplied total of ' : '').explain($labels, $op, $refs) : $sources[$key]);
        $sheet->setCellValueExplicit("H$row", $note, 's');
        if (!$editable) {
            $sheet->getStyle("A$row:H$row")->getFill()->setFillType('solid')->getStartColor()->setRGB('E2F4EF');
            $sheet->getStyle("A$row:D$row")->getFont()->setBold(true);
        }
        if ($editable && !$frozen) {
            $sheet->setCellValue("C$row", $inputs[$key] ?? null);
            $sheet->getStyle("C$row")->getFill()->setFillType('solid')->getStartColor()->setRGB('DEF0FF');
        }
        if ($frozen) {
            $sheet->setCellValue("D$row", $value);
            $sheet->setCellValue("G$row", 'Frozen');
        } elseif ($link) {
            [$title, $sourceRow] = $link;
            $sheet->setCellValue("D$row", "='$title'!D$sourceRow");
            $sheet->setCellValue("G$row", "='$title'!G$sourceRow");
        } else {
            [$amount, $check] = $total ? suppliedTotal($refs, $row) : formulas($rows, $op, $refs, $row);
            $sheet->setCellValue("D$row", $amount);
            $sheet->setCellValue("G$row", $check);
        }
        $sheet->setCellValue("E$row", $value);
        if (!$frozen) {
            if (array_key_exists($line, $reported)) {
                $reading = $reported[$line];
                if (!is_int($reading) && $reading !== 'blank') {
                    throw new \InvalidArgumentException('invalid_reading');
                }
                $sheet->setCellValue("I$row", $reading);
                $sheet->setCellValue("J$row", "=IF(COUNT(D$row,I$row)+(D$row=\"blank\")+(I$row=\"blank\")=2,"
                    ."IF(N(D$row)=N(I$row),\"match\",\"difference\"),\"review\")");
            }
            $sheet->setCellValue("F$row", "=IF(COUNT(D$row,E$row)=2,D$row-E$row,\"\")");
        }
    }
    $end = $sheet->getHighestRow();
    $sheet->getStyle("H3:H$end")->getFont()->setSize(10)->getColor()->setRGB('324F60');
    $sheet->getStyle("G3:G$end")->getFont()->getColor()->setRGB('527373');
    if (!$frozen) {
        if ($reported) {
            $difference = new Conditional();
            $difference->setConditionType(Conditional::CONDITION_EXPRESSION)->addCondition('AND($J3<>"",$J3<>"match")');
            $difference->getStyle()->getFont()->setBold(true)->getColor()->setRGB('B33916');
            $sheet->getStyle("J3:J$end")->setConditionalStyles([$difference]);
        }
        $attention = new Conditional();
        $attention->setConditionType(Conditional::CONDITION_EXPRESSION)->addCondition('AND($G3<>"OK",$G3<>"blank")');
        $attention->getStyle()->getFill()->setFillType('solid')->getEndColor()->setRGB('FDE7BD');
        $attention->getStyle()->getFont()->setBold(true)->getColor()->setRGB('8E3400');
        $sheet->getStyle("G3:G$end")->setConditionalStyles([$attention]);
    }
    $sheet->getStyle('C3:F'.$sheet->getHighestRow())->getNumberFormat()->setFormatCode('#,##0;[Red](#,##0);0');
}
