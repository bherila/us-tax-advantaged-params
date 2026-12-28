<?php
declare(strict_types=1);

namespace FormPilot;

use PhpOffice\PhpSpreadsheet\Calculation\Calculation;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

require __DIR__.'/vendor/autoload.php';
require $argv[1].'/catalog.php';
require __DIR__.'/evaluate.php';
require __DIR__.'/workbook.php';

function check(bool $ok, string $message): void
{
    if (!$ok) {
        throw new \RuntimeException($message);
    }
}

$sources = json_decode(file_get_contents(__DIR__.'/catalog.json'), true, flags: JSON_THROW_ON_ERROR)['inputs'];
$sources += json_decode(file_get_contents(__DIR__.'/schedule-1.json'), true, flags: JSON_THROW_ON_ERROR)['inputs'];
['requests' => $cases, 'comparisons' => $comparisons] = json_decode(stream_get_contents(STDIN), true, flags: JSON_THROW_ON_ERROR);
foreach ($comparisons as [$a, $b, $status]) {
    check(compare($a, $b) === $status, 'Unexpected comparison');
}
$answers = [];
$book = new Spreadsheet();
$book->removeSheetByIndex(0);
$expected = [];
$examples = [];
$reported = ['8' => 12, '10' => 5, 'schedule_1:10' => 10, 'schedule_1:26' => 5];
foreach ($cases as $request) {
    [$year, , , $attachment] = $request + [3 => null];
    $result = evaluate(...$request);
    $answers[] = $result;
    if (is_array($result)) {
        $observed = $attachment ? $reported + ['schedule_1:8a' => 'blank'] : [];
        $sheets = addSheets($book, $sources, ...$request, reported: $observed);
        if ($attachment) {
            $examples[$year] ??= [$request, count($expected)];
        }
        foreach ($sheets as $tab) {
            $expected[] = array_splice($result, 0, $tab->getHighestRow() - 2);
        }
        check(!$result, 'Lost printed rows');
    }
}
// A frozen observation can differ from a recalculation. Retain it verbatim.
$frozen = $expected[2];
$incomeRow = array_search('15', array_column($frozen, 0), true);
$frozen[$incomeRow][2] = 59;
addSheets($book, $sources, 2025, '2025', [], snapshot: $frozen);
$path = $argv[1].'/test.xlsx';
(new Xlsx($book))->save($path);
$book->disconnectWorksheets();
$book = IOFactory::load($path);
$engine = Calculation::getInstance($book);
// Cache within a recalculation, never across edits. Settlement has shared dependencies.
$engine->clearCalculationCache();
foreach ($expected as $index => $lines) {
    $sheet = $book->getSheet($index);
    foreach ($lines as $i => [$line, $key, $value]) {
        $cell = $sheet->getCell('D'.($i + 3));
        check($sheet->getCell('A'.($i + 3))->getValue() === (explode(':', $line)[1] ?? $line), "Wrong label on $line");
        check($cell->isFormula(), "Expected live cell on $line");
        check(!str_contains($cell->getValue(), 'ISNUMBER('), 'Validation obscures the arithmetic on '.$line);
        $actual = $cell->getCalculatedValue();
        if ($sheet->cellExists('J'.($i + 3)) && $sheet->getCell('J'.($i + 3))->isFormula()) {
            $reading = $sheet->getCell('I'.($i + 3))->getValue();
            check($sheet->getCell('J'.($i + 3))->getCalculatedValue() === compare($value, $reading),
                "Wrong comparison on $line");
        }
        check(is_int($value) ? is_numeric($actual) && (float) $actual === (float) $value : $value === $actual,
            "Workbook $index, line $line ($key) expected $value, got $actual");
    }
}
$snapshot = $book->getSheet(count($expected));
check($snapshot->getCell('D'.($incomeRow + 3))->getValue() === 59, 'Recomputed a snapshot');
foreach ($snapshot->getCoordinates() as $coord) {
    check(!$snapshot->getCell($coord)->isFormula(), 'Snapshot contains a formula');
}
$sheet = $book->getSheet(2);
$cell = function (string $line, string $column = 'D') use ($sheet, $expected) {
    $index = array_search($line, array_column($expected[2], 0), true);
    check($index !== false, "No line $line");
    return $sheet->getCell($column.($index + 3));
};
check($cell('1z')->getValue() === '=IF(G12="OK",SUM(D3:D10),G12)', 'Wage subtotal should use a contiguous range');
check($cell('1z', 'H')->getValue() === '1a + 1b + 1c + 1d + 1e + 1f + 1g + 1h', 'Wage arithmetic should exclude informational inputs');
check($cell('11a', 'H')->getValue() === '9 − 10', 'Explain AGI with printed numbers');
check($cell('11b', 'H')->getValue() === 'Copy 11a', 'Explain repeated AGI');
check($cell('37', 'H')->getValue() === '24 + 38 − 33, minimum 0', 'Explain the penalty');
$cell('1a', 'C')->setValue('blank');
$engine->clearCalculationCache();
$wages = $cell('1z')->getCalculatedValue();
check(is_numeric($wages) && (float) $wages === 0.0, 'Confirmed blank wages should count as zero');
$cell('1b', 'C')->setValue(null);
$engine->clearCalculationCache();
check($cell('1z')->getCalculatedValue() === 'unknown', 'A confirmed blank masked missing wages');
$cell('1b', 'C')->setValue(0);
$cell('1a', 'C')->setValue(13000);
$engine->clearCalculationCache();
foreach (['11a' => 95, '11b' => 95, '15' => 70] as $line => $expectedAmount) {
    check($cell((string) $line)->getCalculatedValue() == $expectedAmount, "Edit did not propagate to $line");
}
check($cell('15', 'F')->getCalculatedValue() == 10, 'Expected change of 10 dollars');
// Pasted values can bypass the spreadsheet application's input prompts.
foreach ([1.5, 1_000_000_000_001, 'typo', 'OK', '12'] as $bad) {
    $cell('13b', 'C')->setValueExplicit($bad, is_string($bad) ? 's' : 'n');
    $engine->clearCalculationCache();
    check($cell('13b', 'G')->getCalculatedValue() === 'invalid_input', 'Invalid input was accepted');
    check($cell('15')->getCalculatedValue() === 'unknown', 'Invalid input affected a total');
}
$cell('38', 'C')->setValue(1500);
$engine->clearCalculationCache();
check($cell('35a')->getCalculatedValue() === 'invalid_allocation', 'An excessive carry was accepted');
check($cell('37')->getCalculatedValue() == 5, 'Penalty exceeds overpayment by 5');
$cell('36', 'C')->setValue(0);
$engine->clearCalculationCache();
check($cell('35a')->getCalculatedValue() == 0, 'Penalty should exhaust the refund');
$cell('38', 'C')->setValue(-1);
$engine->clearCalculationCache();
check($cell('38', 'G')->getCalculatedValue() === 'invalid_input', 'Negative penalty before rounding');
check($cell('37')->getCalculatedValue() === 'unknown', 'Bad penalty flowed into amount owed');
$cell('13b', 'C')->setValue('blank');
$engine->clearCalculationCache();
check($cell('15')->getCalculatedValue() == 72, 'A blank line should add nothing');
$cell('13b', 'C')->setValue(null);
$engine->clearCalculationCache();
check($cell('15')->getCalculatedValue() === 'unknown', 'A cleared cell became zero');
// Exercise every numbered input in the two parts, including the 2024 addition.
foreach ($examples as $year => [$request, $index]) {
    $tab = $book->getSheet($index);
    $form = $book->getSheet($index + 1);
    foreach ($expected[$index] as $i => [$line]) {
        $printed = explode(':', $line)[1];
        if (in_array($printed, ['9', '10', '25', '26'], true)) {
            continue;
        }
        $tab->getCell('C'.($i + 3))->setValue(in_array($printed, ['8a', '8d', '8s'], true) ? -100 : 100);
    }
    $engine->clearCalculationCache();
    // Seven main inputs plus 22 (23 with 8v) other inputs, three of which are negative.
    // Twelve adjustments on 11–23 excluding reserved 22, plus twelve on 24a–24z.
    foreach (['8' => $year === 2023 ? 23 : 24, '10' => 24] as $line => $amount) {
        $row = array_search((string) $line, array_column($expected[$index + 1], 0), true);
        check($row !== false && $form->getCell('D'.($row + 3))->getCalculatedValue() == $amount, "Omitted input on $year line $line");
    }
    $inputs = $request[2];
    foreach ($expected[$index] as $i => [, $key]) {
        if (array_key_exists($key, $inputs)) {
            $tab->getCell('C'.($i + 3))->setValue($inputs[$key]);
        }
    }
}
$engine->clearCalculationCache();

// Follow edits through both transfers across a saved pair of sheets. Readings are whole dollars.
$start = $examples[2025][1];
$at = function (string $line, string $col = 'D') use ($expected, $book, $start) {
    $tab = str_contains($line, ':') ? $start : $start + 1;
    $index = array_search($line, array_column($expected[$tab], 0), true);
    check($index !== false, "Missing $line");
    return $book->getSheet($tab)->getCell($col.($index + 3));
};
check($at('8', 'C')->getValue() === null && str_contains($at('8')->getValue(), 'Schedule 1'), 'Editable transfer');
check($at('8', 'I')->getValue() == 12 && $at('8', 'J')->getCalculatedValue() === 'difference', 'Lost discrepancy');
check($at('schedule_1:10', 'J')->getCalculatedValue() === 'match', 'Confused line 10 across forms');
$at('schedule_1:3', 'C')->setValue(600);
$engine->clearCalculationCache();
check($at('8', 'J')->getCalculatedValue() === 'match' && $at('schedule_1:10', 'J')->getCalculatedValue() === 'difference',
    'Reported amounts must survive recalculation');
foreach (['8' => 12, '9' => 112, '11a' => 107, '11b' => 107, '15' => 87] as $line => $amount) {
    check($at((string) $line)->getCalculatedValue() == $amount, "Income transfer failed on $line");
}
$at('schedule_1:20', 'C')->setValue(500);
$engine->clearCalculationCache();
check($at('10')->getCalculatedValue() == 7 && $at('15')->getCalculatedValue() == 85, 'Adjustment transfer failed');
$at('schedule_1:8a', 'C')->setValue(1);
$engine->clearCalculationCache();
check($at('schedule_1:8a', 'G')->getCalculatedValue() === 'invalid_input', 'Positive loss accepted');
check($at('8', 'J')->getCalculatedValue() === 'review' && $at('15')->getCalculatedValue() === 'unknown', 'Invalid income transferred');
$at('schedule_1:8a', 'C')->setValue('blank');
$at('schedule_1:24z', 'C')->setValue(null);
$engine->clearCalculationCache();
check($at('8')->getCalculatedValue() == 12 && $at('10')->getCalculatedValue() === 'unknown', 'Missing 24z treated as zero');
check($at('15')->getCalculatedValue() === 'unknown' && $at('8', 'I')->getValue() == 12, 'Lost reported income');
$book->disconnectWorksheets();

if (isset($argv[2])) {
    $demo = new Spreadsheet();
    $demo->removeSheetByIndex(0);
    foreach ($examples as $year => [$request, $start]) {
        $readings = $year === 2025 ? $reported : [];
        addSheets($demo, $sources, ...$request, reported: $readings);
    }
    addSheets($demo, $sources, 2025, '2025', [], snapshot: $expected[$examples[2025][1] + 1]);
    $demo->setActiveSheetIndexByName('2025 Form 1040');
    (new Xlsx($demo))->save($argv[2]);
}
echo json_encode([DIGEST, $answers], JSON_THROW_ON_ERROR);
