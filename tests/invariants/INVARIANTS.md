# Invariant audit

The audit below records the original observations from the working tree based
on `883a1ec`. The follow-up repaired the covered cases and added the 31
checks to the normal suite. The table records the original witnesses so
the reason for each regression test remains available.

The audit covers candidates derived from regression history, source comments,
state transitions and producer/consumer pairs. The proof assumptions and
open boundaries define the scope.

## Reproduction

Run from the repository root with dependencies installed.

```sh
pnpm test
uv run --no-project tests/invariants/prove.py
pnpm test:claims
pnpm test:claims -t C12
```

- The normal suite includes the 11 finite checks and the 31 follow-up
  checks. `pnpm test:claims` also runs those 31 checks on their own.
- [prove.py](prove.py) uses a pinned Z3 dependency in an isolated environment.
  It checks each set of assumptions for satisfiability, then requires the
  assumptions and negated conclusion to be unsatisfiable. Unknown and timeout
  fail the run. The obligations describe mathematical models over integers.

## Follow-up contracts

- The final 20-label limit includes the mandatory blog label. Equal names
  ignoring case retain the spelling of their first occurrence. Comment
  enrichment selects the first ten eligible issues in source order.
- Article keys distinguish numeric GitHub IDs from number and title fallbacks. Existing numeric anchors keep their URLs. Distinct rows
  still need a distinguishing field. The fixed-width legacy hash can collide.
- Backlog parsing accepts CRLF, keeps header identity, rejects malformed list
  starts and folds adjacent prose lines. This parser implements a YAML subset.
- Markdown preserves the double-backtick example from C07. General Markdown
  idempotence remains open.
- Percentiles use nearest rank. Price freshness and totals share one age rule.
- The buffered README read uses a single deadline from request to body. Callers
  that request a raw response retain the headers deadline.
- The Data API retries reads after an ambiguous binding failure. A failed
  write attempt returns 502 without automatic replay. The response alone
  cannot establish whether the upstream applied the write.

## Original counterexamples

### Quotas and metrics

[Logic probes](logic.claim.mjs) and [API probes](api.claim.mjs) exercise
[rateLimit](../../src/lib/rateLimit.js), [apiClient](../../src/lib/apiClient.js)
and [metrics](../../src/lib/metrics.js).

| ID  | Proposed invariant                                | Witness and result                                                                                                                                                                          |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C12 | Cleanup preserves the hourly limit.               | Admit ten events at 59 minutes. At 60 minutes cleanup removes all ten because their age is exactly one minute. An eleventh event passes. This requires a process that lives to run cleanup. |
| C13 | A full bucket reports its earliest reopening.     | Two events at 0 and 1 ms with a 60,000 ms window give 60,001 on acceptance and 60,000 on immediate rejection.                                                                               |
| C16 | The response reports the enforced quota.          | The comment route accepts 30 requests, then advertises 20 on request 31. The header is constant across routes.                                                                              |
| C10 | A returned report is an immutable snapshot.       | Read a report after 1 ms, then record 2 ms. The old count stays 1 but its shared bucket now contains 2.                                                                                     |
| C11 | At least 95% of observations are at or below p95. | For [1, 1000] the reported p95 is 1. Coverage is 50%. This is a lower-index quantile convention, not a nearest-rank guarantee.                                                              |

### UI state, identity and transport

[Hook probes](hooks.claim.jsx) use the actual hooks and their installed cache
implementation. Timing findings assume the same JS runtime, not a full reload.

| ID  | Proposed invariant                                              | Witness and result                                                                                                                                                                                               |
| --- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C19 | Remount after sign-in observes the new author capability.       | Return false, switch the mock to true, remount. The shared five-minute [hook cache](../../src/lib/useAuthorCapability.js) still returns false despite the route's no-store header. This concerns UI state only.  |
| C20 | Refresh never repeats a page.                                   | Load a, append b, then refresh at distinct millisecond ticks. [useAdminResource](../../src/lib/useAdminResource.js) replays the last cursor and appends b again.                                                 |
| C21 | Immediate loadMore advances the cursor.                         | Freeze the clock at the first response. The same cache key is still fresh at age zero and the list stays [a].                                                                                                    |
| C26 | New root folders start expanded.                                | Mount [FileTree](../../src/components/admin/FileTree.js) empty, then supply notes/today.md. The new folder is collapsed because expansion was initialized only on mount.                                         |
| C29 | Empty settings replace old settings.                            | Seed blog.labels with old. A successful response with an empty result leaves old in session storage because [useSettings](../../src/lib/useSettings.js) checks truthiness.                                       |
| C30 | Whitespace-only Google credentials disable sign-in with Google. | A single space in each variable enables the provider in [auth options](../../src/pages/api/auth/[...nextauth].js).                                                                                               |
| C01 | Distinct articles have distinct keys.                           | An id of 1 and another article with only number 1 both map to the string 1 in [articleKey](../../src/lib/articleKey.js). Mixed projections are required.                                                         |
| C02 | An article key cannot equal the close sentinel.                 | An empty title with no id or number maps to the empty string. This is outside the normal complete GitHub record shape.                                                                                           |
| C09 | Content hashes uniquely identify text.                          | Aa and BB hash to 2112 in [Requests](../../src/lib/Requests.js). No current uniqueness requirement was established.                                                                                              |
| C14 | Every JSON body is serialized.                                  | The admin fetch helper omits false. Existing callers generally send objects.                                                                                                                                     |
| C22 | The timeout bounds the entire response.                         | Resolve headers immediately and keep the stream open. After the deadline the signal is still live. [fetchWithTimeout](../../src/lib/fetchWithTimeout.js) covers only the fetch promise.                          |
| C23 | Every successful empty response parses by default.              | A synthetic 204 rejects in [dataApiFetch](../../src/lib/dataApiClient.js) during JSON decoding. The current revoke handler returns JSON.                                                                         |
| C25 | A write is delivered at most once.                              | A fake binding applies a POST then throws before returning. The fallback receives the identical POST. Two deliveries are possible. Actual duplicate effects depend on the receiver and were not tested remotely. |
| C27 | Encoding the image URL and decoding it preserves the target.    | A caption containing one%26two survives the browser query parser. The [proxy](../../src/pages/api/image-proxy.js) decodes it again to one&two, changing query structure.                                         |

### Content and representation

| ID  | Proposed invariant                                                                        | Witness and result                                                                                                                                                                   |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C03 | Unexpected entries abort [backlog parsing](../../src/lib/backlogParser.js).               | A list entry containing only `- bad` is silently skipped.                                                                                                                            |
| C04 | List header identity is preserved.                                                        | Header id a followed by body id b returns b.                                                                                                                                         |
| C05 | LF and CRLF documents are equivalent.                                                     | A CR after the ideas marker prevents the exact line match.                                                                                                                           |
| C06 | All malformed quotes are rejected.                                                        | An id beginning with a double quote and ending in abc loses the final c without an error.                                                                                            |
| C31 | Folded prose uses YAML space folding.                                                     | A greater-than block containing one and two on adjacent lines keeps a newline. This matters only if YAML folding is required of the minimal parser.                                  |
| C07 | [Markdown cleanup](../../src/lib/markdown-utils.js) is idempotent.                        | A URL surrounded by two backticks per side loses one pair per pass.                                                                                                                  |
| C08 | Invalid timestamps always produce a dash.                                                 | 8,640,000,000,001 seconds exceeds the Date range. [formatUnixTime](../../src/lib/format.js) returns Invalid Date.                                                                    |
| C15 | [Issue creation](../../src/pages/api/issues.js) sends at most 20 labels.                  | Twenty distinct non-blog names pass validation and the added blog label yields 21. Decide whether the limit is on supplied or published labels.                                      |
| C17 | The first ten issues with comments are enriched.                                          | Ten empty issues followed by one with comments leave the eleventh untouched. The implementation and F6 bound the first ten positions. The source comment describes a different rule. |
| C18 | Invalid label types always yield 400.                                                     | A JSON object with a numeric trim field reaches an optional call on a nonfunction and yields 500.                                                                                    |
| C28 | Published labels are unique ignoring case.                                                | News and news both survive. Only blog receives case-insensitive treatment.                                                                                                           |
| C24 | The stale count and [freshness](../../src/config/modelPrices.js) agree at all timestamps. | At 30 days plus 1 ms the raw comparison says stale but rounded freshness says ok. The current date-only snapshot agrees.                                                             |

## Original proof models and their scope

All arithmetic models use mathematical integers. Applying them to JS requires
finite values, exact integer operations within the safe range and, for rounded
comparisons, the same rounding decision. The script reads page sizes from
IssueList. Other constants and transition formulas are transcribed and must
be reviewed when the implementation changes.

| IDs          | Statement and connection to source                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1–P2        | For a stable nonempty filtered array and size s, index i has exactly one page floor(i/s)+1. Half-open slices meet at p×s, and the final slice covers n. This concerns [settled list state](../../src/components/IssueList.js), not transient renders during filtering.                                                                                                                                                                                                                                    |
| P3–P4, P19   | Rounding then clamping a finite page size yields 1 through 500. For a fixed ordered set with unique keys, a valid cursor and a strict greater-than query, [the worker](../../services/data-api/worker.mjs) returns min(remaining, limit) rows. Its extra row signals more work exactly. Each nonfinal step reduces the ceiling page count by one. Induct to termination. Concurrent edits and client cache behavior are outside that proof.                                                               |
| P5, P16      | With n distinct trimmed inputs and b case variants of blog, output length is 1+n−b. It exceeds 20 exactly when n=20 and b=0. The ordered non-blog slots survive a second normalization when the result fits. Exact deduplication keeps first occurrences and the canonical prefix is removed then reinserted.                                                                                                                                                                                             |
| P6–P9, P18   | Start with zero entries. Expire exactly timestamps at or before now−window. Only append when the retained count is below the positive cap. Induction preserves the cap for one identifier with a fixed policy, monotone clock and no other eviction. Cleanup is safe with retention at least the window. The actual one-hour discrepancy is age in [60,000, 3,600,000) ms. Retry rounding is positive at the same clock reading. A new accepted timestamp overstates the earliest reset by newest−oldest. |
| P10–P11, P17 | Sorted rank indices are ordered and in bounds. Count, duration length and sum of buckets start at zero and each increment once per record, assuming no external mutation. With distinct durations and 2–19 samples the lower p95 rank covers less than 95%. This does not imply snapshot isolation.                                                                                                                                                                                                       |
| P12–P13      | The raw and rounded 30-day tests differ only in (30, 30.5) days. Integral day differences cannot be in that interval.                                                                                                                                                                                                                                                                                                                                                                                     |
| P14          | Equality with one selected value cannot hold for two distinct keys. The distinctness hypothesis fails in C01.                                                                                                                                                                                                                                                                                                                                                                                             |
| P15          | At most one binding attempt followed by one fallback gives at most two deliveries if each attempt delivers at most once. Both can deliver, as in C25.                                                                                                                                                                                                                                                                                                                                                     |

### Exhaustive checks of the implementation

[finite.test.mjs](finite.test.mjs) and [the API suite](../api.test.mjs) check
the following finite domains without sampling.

- F1 covers the empty string and all 65,536 UTF-16 units at the start and
  after a prefix. Both validators test the same first-character condition
  and membership in the same forbidden ASCII set. For any longer string,
  appending one unit preserves a rejection or adds exactly its membership
  test. Surrogate pairs cannot encode a forbidden ASCII character. Induction
  therefore extends agreement to all primitive strings, excluding nonstrings.
- F2–F4 and F9 check all current price entries, maximal role runs, resolved
  role models, chain membership, the 32 TTS subsets, freshness totals and
  the distinction between zero and missing prices. They do not verify prices
  against suppliers.
- F5 runs all 4⁵ traces of two clients, a 30-second tick and cleanup, against
  a history oracle with cap two and a one-minute window. C12 uses a different
  window. F6 checks all 2¹⁰ comment-presence masks with a populated eleventh
  row, unique issue numbers and successful upstream responses. It now
  checks the first ten eligible rows.
- F7 inserts every binary path at depths one through four twice. In general,
  each nonempty normalized path follows one Map edge per parent component
  and performs exactly one push. By induction on inserted rows, every such
  occurrence is retained once. Empty paths are skipped. This does not
  guarantee unique rendering keys for duplicate inputs.
- F8 tests every accepted integer limit with an encoded cursor. F10 tests
  256 prefix characters with three JSON extension spellings. F11 checks all
  128 method subsets against each of seven methods.

## Follow-up proof obligations

P20 verifies that an accepted canonical label count stays within the final
limit. P21 checks nearest-rank p95 coverage for any positive sample size in
the integer model. P22 shows that using the full per-key window for cleanup
removes exactly the expired entries. P23 verifies the single-attempt delivery
bound for writes. P5, P8, P12, P15, P16, P17 and P18 describe the original
algorithms and serve as records of the disproved assumptions.

## Open boundaries

No result establishes live OAuth behavior, cross-instance quota consistency,
browser layout, third-party availability, database isolation under concurrent
writes, worker deployment behavior or every possible React interleaving.
The evidence above applies to the stated functions, models and fixtures.
