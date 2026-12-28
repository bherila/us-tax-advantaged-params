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

$cases = json_decode(stream_get_contents(STDIN), true, flags: JSON_THROW_ON_ERROR);
$answers = [];
$book = new Spreadsheet();
$book->removeSheetByIndex(0);
$expected = [];
foreach ($cases as [$year, $revision, $inputs]) {
    $result = evaluate($year, $revision, $inputs);
    $answers[] = $result;
    if (is_array($result)) {
        addSheet($book, $year, $revision, $inputs);
        $expected[] = $result;
    }
}
// A frozen observation can differ from a recalculation. Retain it verbatim.
$frozen = $expected[2];
$frozen[array_key_last($frozen)][2] = 59;
addSheet($book, 2025, '2025', [], $frozen);
$path = $argv[1].'/test.xlsx';
(new Xlsx($book))->save($path);
$book->disconnectWorksheets();
$book = IOFactory::load($path);
$engine = Calculation::getInstance($book);
$engine->disableCalculationCache();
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
check($snapshot->getCell('D'.(count($frozen) + 2))->getValue() === 59, 'Recomputed a snapshot');
foreach ($snapshot->getCoordinates() as $coord) {
    check(!$snapshot->getCell($coord)->isFormula(), 'Snapshot contains a formula');
}
$sheet = $book->getSheet(2);
$cell = function (string $line, string $column = 'D') use ($sheet, $expected) {
    $index = array_search($line, array_column($expected[2], 0), true);
    check($index !== false, "No line $line");
    return $sheet->getCell($column.($index + 3));
};
$cell('1z', 'C')->setValue(13000);
foreach (['11a' => 95, '11b' => 95, '15' => 70] as $line => $expectedAmount) {
    check($cell((string) $line)->getCalculatedValue() == $expectedAmount, "Edit did not propagate to $line");
}
check($cell('15', 'F')->getCalculatedValue() == 10, 'Expected change of 10 dollars');
// Pasted values can bypass the spreadsheet application's input prompts.
foreach ([1.5, 1_000_000_000_001, 'typo', 'OK', '12'] as $bad) {
    $cell('13b', 'C')->setValueExplicit($bad, is_string($bad) ? 's' : 'n');
    check($cell('13b', 'G')->getCalculatedValue() === 'invalid_input', 'Invalid input was accepted');
    check($cell('15')->getCalculatedValue() === 'unknown', 'Invalid input affected a total');
}
$cell('13b', 'C')->setValue(null);
check($cell('15')->getCalculatedValue() === 'unknown', 'A cleared cell became zero');
$book->disconnectWorksheets();

if (isset($argv[2])) {
    $demo = new Spreadsheet();
    $demo->removeSheetByIndex(0);
    foreach (array_slice($cases, 0, 3) as [$year, $revision, $inputs]) {
        addSheet($demo, $year, $revision, $inputs);
    }
    addSheet($demo, 2025, '2025', [], $expected[2]);
    $demo->setActiveSheetIndex(2);
    (new Xlsx($demo))->save($argv[2]);
}
echo json_encode([DIGEST, $answers], JSON_THROW_ON_ERROR);
