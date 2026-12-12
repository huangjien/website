# /// script
# requires-python = ">=3.10"
# dependencies = ["z3-solver==5.5.0"]
# ///
"""Prove the arithmetic models in INVARIANTS.md by refuting their negations."""

from pathlib import Path
import re

from z3 import Bool, Sum, And, If, Implies, Ints, Not, Or, Solver, sat, unsat


def prove(name, assumptions, conclusion):
    solver = Solver()
    solver.set(timeout=10000)
    solver.add(*assumptions)
    if solver.check() != sat:
        raise RuntimeError(f"{name}: inconsistent or undecided assumptions")
    solver.add(Not(conclusion))
    result = solver.check()
    if result != unsat:
        raise RuntimeError(f"{name}: {solver.model() if result == sat else result}")
    print(f"PROVED  {name}")


# IssueList uses a 1-based page and a 0-based Array.slice.
n, i, p, q = Ints("n i p q")
root = Path(__file__).resolve().parents[2]
issue_list = (root / "src/components/IssueList.js").read_text()
sizes = [int(x) for x in re.findall(r"""<option value=['"](\d+)['"]""", issue_list)]
if not sizes or any(size <= 0 for size in sizes):
    raise ValueError("Check IssueList page size choices")
for size in sizes:
    pages = (n + size - 1) / size
    owner = i / size + 1
    prove(
        f"P1.{size} item belongs to exactly one legal page",
        [n > 0, i >= 0, i < n],
        And(
            owner >= 1,
            owner <= pages,
            And((p - 1) * size <= i, i < p * size) == (p == owner),
        ),
    )
    prove(
        f"P2.{size} adjacent slices are contiguous and last page covers tail",
        [n > 0, p >= 1, p <= pages, q == p + 1],
        And(
            (p - 1) * size < n,
            p * size == (q - 1) * size,
            Implies(p == pages, p * size >= n),
        ),
    )

# Worker cursor pagination, measured by rows remaining in a static ordered set.
remaining, limit = Ints("remaining limit")
take = If(remaining < limit, remaining, limit)
fetched = If(remaining < limit + 1, remaining, limit + 1)
prove(
    "P3 nonempty page decreases remaining count, next iff more rows",
    [remaining > 0, limit >= 1, limit <= 500],
    And(
        take > 0,
        take <= remaining,
        take <= limit,
        remaining - take < remaining,
        (fetched > limit) == (remaining > take),
    ),
)
(rounded,) = Ints("rounded")
clipped = If(rounded < 1, 1, If(rounded > 500, 500, rounded))
prove(
    "P4 client clamp satisfies worker bounds and is identity inside",
    [],
    And(
        clipped >= 1,
        clipped <= 500,
        Implies(And(rounded >= 1, rounded <= 500), clipped == rounded),
    ),
)

# Label inputs are counted AFTER exact trim/deduplication.
labels, blog_variants = Ints("labels blog_variants")
published = 1 + labels - blog_variants
prove(
    "P5 exact condition for exceeding 20 outgoing labels",
    [labels >= 0, labels <= 20, blog_variants >= 0, blog_variants <= labels],
    And(
        published >= 1,
        published <= 21,
        (published > 20) == And(labels == 20, blog_variants == 0),
    ),
)

# Inductive step. Between two calls only expiry is permitted to remove entries.
previous, expired, cap = Ints("previous expired cap")
live = previous - expired
count = If(live < cap, live + 1, live)
prove(
    "P6 quota inductive step without premature eviction",
    [cap > 0, previous >= 0, previous <= cap, expired >= 0, expired <= previous],
    And(count >= 1, count <= cap, (count > live) == (live < cap), cap - count >= 0),
)
now, stamp, window, retention = Ints("now stamp window retention")
prove(
    "P7 cleanup retains all live entries when retention covers window",
    [retention >= window, window > 0, stamp <= now, stamp > now - window],
    stamp > now - retention,
)
prove(
    "P8 exact premature eviction interval for hourly quotas",
    [stamp <= now],
    And(stamp > now - 3600000, stamp <= now - 60000)
    == And(now - stamp >= 60000, now - stamp < 3600000),
)
prove(
    "P9 retry delay is positive and rounds up by less than a second",
    [window > 0, stamp <= now, stamp > now - window],
    And(
        (stamp + window - now + 999) / 1000 >= 1,
        (stamp + window - now + 999) / 1000 * 1000 >= stamp + window - now,
        (stamp + window - now + 999) / 1000 * 1000 < stamp + window - now + 1000,
    ),
)

# Mathematical ranks; JS floating-point rounding is treated in the report.
ranks = [(n - 1) * percentile / 100 for percentile in (50, 95, 99)]
prove(
    "P10 percentile ranks are ordered and in range",
    [n >= 1],
    And(ranks[0] >= 0, ranks[0] <= ranks[1], ranks[1] <= ranks[2], ranks[2] < n),
)
total, bucket_sum, length = Ints("total bucket_sum length")
prove(
    "P11 one append and one bucket increment preserve count equality",
    [total == bucket_sum, total == length, total >= 0],
    And(total + 1 == bucket_sum + 1, total + 1 == length + 1),
)
(age,) = Ints("age")
warn = (age + 43200000) / 86400000 > 30
stale = age > 30 * 86400000
prove(
    "P12 disagreement interval for stale count and freshness display",
    [],
    (warn != stale) == And(age > 2592000000, age < 2635200000),
)
prove("P13 agreement at whole-day precision", [age % 86400000 == 0], warn == stale)

# Equality over integers suffices for opaque, interned nonempty article keys.
left, right, selected = Ints("left right selected")
prove(
    "P14 distinct keys prevent simultaneous selection",
    [left != right],
    Not(And(selected == left, selected == right)),
)
# A successful request can fail at the binding after a side effect, and retry.
first, retry = Ints("first retry")
prove(
    "P15 one retry bounds deliveries at two, not one",
    [Or(first == 0, first == 1), Or(retry == 0, retry == 1)],
    And(first + retry <= 2, (first + retry > 1) == And(first == 1, retry == 1)),
)

# Represent an arbitrary accepted set by up to 20 distinct label slots.
# The vector retains slot order. Canonical "blog" is an additional first slot.
present = [Bool(f"present_{j}") for j in range(20)]
is_blog = [Bool(f"blog_{j}") for j in range(20)]
kept = [And(p, Not(b)) for p, b in zip(present, is_blog)]
again = [And(k, Not(b)) for k, b in zip(kept, is_blog)]
output_size = 1 + Sum([If(k, 1, 0) for k in kept])
prove(
    "P16 normalized labels can be resubmitted unchanged unless all 20 slots are non-blog",
    [],
    And(
        (output_size <= 20) == Not(And(*kept)),
        Implies(output_size <= 20, And(*[a == k for a, k in zip(again, kept)])),
    ),
)

# Floor interpolation vs the nearest-rank coverage requirement, with distinct times.
prove(
    "P17 lower p95 misses required coverage for every sample of size 2 to 19",
    [n >= 2, n < 20],
    100 * (ranks[1] + 1) < 95 * n,
)

# Earliest time the oldest accepted request drops from a full sliding window.
newest, t = Ints("newest t")
prove(
    "P18 reset overstatement on a full accepted request",
    [window > 0, stamp <= newest, newest < stamp + window],
    And(
        (newest + window == stamp + window) == (newest == stamp),
        newest + window - (stamp + window) < window,
        (stamp > t - window) == (t < stamp + window),
    ),
)

# If the worker response consumes all remaining rows except the last, only the
# last row remains. More generally, repeated pages finish in ceil(n/limit) steps.
# Use the division algorithm rather than variable division in the solver.
pages_left, tail = Ints("pages_left tail")
prove(
    "P19 a nonfinal page consumes exactly one full page of work",
    [
        limit > 0,
        pages_left >= 2,
        tail >= 1,
        tail <= limit,
        remaining == (pages_left - 1) * limit + tail,
    ],
    And(remaining > limit, remaining - take == (pages_left - 2) * limit + tail),
)

# Follow-up policies. The preceding formulas preserve the original audit models.
non_blog = Ints("non_blog")[0]
prove(
    "P20 accepted label counts include exactly one mandatory blog slot",
    [non_blog >= 0, non_blog < 20],
    And(1 + non_blog >= 1, 1 + non_blog <= 20),
)
nearest = (95 * n + 99) / 100
prove(
    "P21 nearest-rank p95 is in range and covers at least 95 percent",
    [n > 0],
    And(nearest >= 1, nearest <= n, 100 * nearest >= 95 * n),
)
prove(
    "P22 per-identifier cleanup expires exactly the inactive timestamps",
    [retention == window, window > 0],
    (stamp <= now - retention) == (stamp <= now - window),
)
prove(
    "P23 at most one write is delivered when unsafe methods have no fallback",
    [Or(first == 0, first == 1), retry == 0],
    first + retry <= 1,
)
