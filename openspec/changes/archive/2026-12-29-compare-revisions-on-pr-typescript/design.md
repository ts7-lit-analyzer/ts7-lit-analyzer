# Design

## Context

The comparison runner builds two isolated product trees using packages installed in the measurement checkout. The driver and fixture are already shared. The current compatibility check rejects a TypeScript pin change before either build starts.

## Goals / Non-Goals

Measure source changes under one verified TypeScript 7 SDK. Keep ordinary graph checks, exact endpoints, build failures, workload assertions and independent replay intact. Measuring the compiler upgrade itself requires separate runs.

## Decisions

- Check the installed graph, checkout and head exactly before sharing the SDK. Validate each original manifest against its lock. Keep the existing path for identical versions and workspace transfers.
- For different SDK pins, compare the graphs with only verified direct TypeScript pins and their matching native leaf versions and integrity values normalized. Require identical roles, platform sets and non-version metadata. Reject peers, additional edges, stale pins or any other graph difference. Keep the comparison in memory.
- Resolve each declared TypeScript link from the installed head package in the corresponding workspace. Keep existing store and version checks. Build unmodified sources and use the same frozen workload.
- Record both pins and the effective SDK in report inputs and explain the scope in rendered output. The current base verifier can still replay the raw evidence.

## Risks / Trade-offs

An older product might fail to compile or run against the head SDK. Keep that failure visible. Do not retry with a different SDK or publish a verdict on partial evidence.
