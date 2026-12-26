## Context

The [reproduction](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/111) yields one incomplete check on line six of the original fixture, even though the direct callback result and the extracted call are known. With Node 26 and TS 7.1.0-beta the same overload returns `TemplateResult<1> | undefined` in the initializer and `unknown` inline. In both cases its instantiated true callback returns `TemplateResult<1>`. The missing false callback has inner return `undefined` or `unknown` respectively. A receiving annotation of `unknown` outside Lit reproduces this difference. The installed Lit implementation returns the true callback's value or the optional false callback's value, hence `undefined` when absent.

## Goals / Non-Goals

Preserve proven child rendering, genuine uncertainty and ordinary checker results for unrelated calls. Avoid re-inference, type reconstruction, alternate snapshots and changes to Lit's declarations. Keep property writes (#105), other helper contracts (#115) and CLI or editor policy out of this change.

## Decisions

1. Keep the existing captured checker and value resolution in core. Only consider a direct two-argument, non-spread child call with a contextual `unknown` result, no explicit type arguments and no call indirection. Verify the resolved Lit export and selected declaration from the same canonical module using existing symbol provenance. Reject a local value typed as `typeof when`, a name collision, a mismatched overload or an unsupported shape. Neither a printed name nor a signature alone establishes identity.
2. Use the actual checker return from one unambiguous callback together with its instantiated parameter evidence. Do not select one overloaded result, fill in generic defaults, accept error types or promote `any` into positive evidence. Require supported call and callback shapes. Leave an unavailable or ambiguous answer under the established incomplete policy. Reuse child value classification for the callback and omitted `undefined`, preserving sentinel, directive and unsupported evidence. The checker type of the original call remains unchanged. Extra reads are confined to candidates.
3. Preserve custom generic results proven by TS. The study includes a fixed optional return, an optional parameter with a default, an additional possible non-renderable result and a borrowed signature. A blanket fallback from the supplied callbacks cannot account for these alternatives. Report this remaining limit explicitly in the parity evidence.
4. Check the original example and catalog separately from a negative control. An uncertain fallback added and removed in a real host must change coverage on the live file. Verify the retained unrelated binding error, compare saved outputs to the CLI and check both exit policies. A clean Problems list alone cannot establish complete coverage.

## Risks / Trade-offs

Deeper inference can be tempting when a callback has a concrete body and a wider declared return. Trust only verified checker evidence. Do not recursively inspect callback syntax to reconstruct a return type. Preserve the supported scope when Lit declarations change. The previously independent catalog property diagnostic stays visible until #105.
