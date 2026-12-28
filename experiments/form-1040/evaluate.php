<?php
declare(strict_types=1);

namespace FormPilot;

/** Input amounts are integer cents. Results are [printed line, concept, dollars or status]. */
function evaluate(int $year, string $revision, array $inputs, ?array $attachment = null): array|string
{
    $plan = lookup($year, $revision, $attachment);
    if ($plan === null) {
        return 'unsupported_edition';
    }
    [$rows, $order] = $plan;
    $result = [];
    $positions = [];
    foreach ($rows as $i => [$line, $key, $op, $refs]) {
        $result[] = [$line, $key, 'unknown'];
        if ($refs === [] || $op === 'sum_or_supplied') {
            $positions[$key] = $i;
        }
    }
    foreach ($inputs as $key => $value) {
        if (!isset($positions[$key])) {
            return 'unexpected_input';
        }
        $i = $positions[$key];
        if (is_int($value)) {
            if (abs($value) > 1_000_000_000_000 ||
                ($value < 0 && in_array($rows[$i][2], ['nonnegative_input', 'sum_or_supplied'], true)) ||
                ($value > 0 && $rows[$i][2] === 'nonpositive_input')) {
                return 'invalid_input';
            }
            $result[$i][2] = ($value <=> 0) * intdiv(abs($value) + 50, 100);
        } elseif (in_array($value, ['unknown', 'blank', 'unsupported', 'inapplicable'], true)) {
            $result[$i][2] = $value;
        } else {
            return 'invalid_input';
        }
    }
    foreach ($order as $i) {
        [, , $op, $refs] = $rows[$i];
        if ($op === 'sum_or_supplied' && $result[$i][2] !== 'unknown') {
            // Keep a supplied total. Its parts must be unknown, so that nothing is counted twice.
            foreach ($refs as $ref) {
                if ($result[$ref][2] !== 'unknown') {
                    return 'unexpected_input';
                }
            }
            continue;
        }
        $args = array_map(fn ($ref) => $result[$ref][2] === 'blank' ? 0 : $result[$ref][2], $refs);
        $result[$i][2] = match (true) {
            $op === 'copy' => $result[$refs[0]][2],
            count(array_filter($args, 'is_int')) !== count($args) => 'unknown',
            $op === 'sum', $op === 'sum_or_supplied' => array_sum($args),
            $op === 'subtract' => $args[0] - $args[1],
            $op === 'positive_difference' => max(0, array_sum(array_slice($args, 0, -1)) - $args[array_key_last($args)]),
            $op === 'allocated_remainder' => allocatedRemainder(...$args),
        };
    }
    return $result;
}

function allocatedRemainder(int $amount, int $charge, int $election): int|string
{
    $available = max(0, $amount - $charge);
    return $election > $available ? 'invalid_allocation' : $available - $election;
}

/** Compare whole dollars after calculation. The observation is never an input. */
function compare(int|string $calculated, int|string $reported): string
{
    $left = $calculated === 'blank' ? 0 : $calculated;
    $right = $reported === 'blank' ? 0 : $reported;
    if (!is_int($left) || !is_int($right)) {
        return 'review';
    }
    return $left === $right ? 'match' : 'difference';
}
