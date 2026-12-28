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
$cases = json_decode(stream_get_contents(STDIN), true, flags: JSON_THROW_ON_ERROR);
$answers = [];
$book = new Spreadsheet();
$book->removeSheetByIndex(0);
$expected = [];
foreach ($cases as [$year, $revision, $inputs]) {
    $result = evaluate($year, $revision, $inputs);
    $answers[] = $result;
    if (is_array($result)) {
        addSheet($book, $sources, $year, $revision, $inputs);
        $expected[] = $result;
    }
}
// A frozen observation can differ from a recalculation. Retain it verbatim.
$frozen = $expected[2];
$incomeRow = array_search('15', array_column($frozen, 0), true);
$frozen[$incomeRow][2] = 59;
addSheet($book, $sources, 2025, '2025', [], $frozen);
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
        check($cell->isFormula(), "Expected live cell on $line");
        check(!str_contains($cell->getValue(), 'ISNUMBER('), 'Validation obscures the arithmetic on '.$line);
        $actual = $cell->getCalculatedValue();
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
$book->disconnectWorksheets();

if (isset($argv[2])) {
    $demo = new Spreadsheet();
    $demo->removeSheetByIndex(0);
    foreach (array_slice($cases, 0, 3) as [$year, $revision, $inputs]) {
        addSheet($demo, $sources, $year, $revision, $inputs);
    }
    addSheet($demo, $sources, 2025, '2025', [], $expected[2]);
    $demo->setActiveSheetIndex(2);
    (new Xlsx($demo))->save($argv[2]);
}
echo json_encode([DIGEST, $answers], JSON_THROW_ON_ERROR);
