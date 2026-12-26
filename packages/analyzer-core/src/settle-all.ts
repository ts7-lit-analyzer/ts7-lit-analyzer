/** Do not release a snapshot while work from a rejected group is still pending. */
export async function settleAll<T>(operations: Promise<T>[]): Promise<T[]> {
  const results = await Promise.allSettled(operations);
  return results.map((result) => {
    if (result.status === 'rejected') throw result.reason;
    return result.value;
  });
}

const fileGroupSize = 4;

/** Settle the whole group under the same lease before dispatching more work. */
export async function mapFiles<Input, Output>(
  inputs: readonly Input[],
  operation: (input: Input) => Promise<Output>
): Promise<Output[]> {
  const results: Output[] = [];
  for (let start = 0; start < inputs.length; start += fileGroupSize) {
    const group = inputs.slice(start, start + fileGroupSize);
    const completed = await settleAll(group.map(operation));
    results.push(...completed);
  }

  return results;
}
