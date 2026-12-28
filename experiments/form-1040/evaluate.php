<?php
declare(strict_types=1);

namespace FormPilot;

/** Input amounts are integer cents. Results are [printed line, concept, dollars or status]. */
function evaluate(int $year, string $revision, array $inputs): array|string
{
    $rows = lookup($year, $revision);
    if ($rows === null) {
        return 'unsupported_edition';
    }
    $keys = array_column(array_filter($rows, fn ($r) => $r[2] === 'input'), 1);
    foreach ($inputs as $key => $value) {
        if (!in_array($key, $keys, true)) {
            return 'unexpected_input';
        }
        if (is_int($value) ? abs($value) > 1_000_000_000_000
            : !in_array($value, ['unknown', 'blank', 'unsupported', 'inapplicable'], true)) {
            return 'invalid_input';
        }
    }
    $result = [];
    foreach ($rows as [$line, $key, $op, $refs]) {
        // A line that was read and is blank adds nothing. Every other status blocks the total.
        $args = array_map(fn ($i) => $result[$i][2] === 'blank' ? 0 : $result[$i][2], $refs);
        $cents = $inputs[$key] ?? 'unknown';
        $value = match (true) {
            $op === 'input' => is_int($cents) ? ($cents <=> 0) * intdiv(abs($cents) + 50, 100) : $cents,
            $op === 'copy' => $result[$refs[0]][2],
            count(array_filter($args, 'is_int')) !== count($args) => 'unknown',
            $op === 'sum' => array_sum($args),
            $op === 'subtract' => $args[0] - $args[1],
            $op === 'positive_difference' => max(0, $args[0] - $args[1]),
        };
        $result[] = [$line, $key, $value];
    }
    return $result;
}
