/** A bounded implementation paired with a callable declaration. No native nodes. */
export interface FactorySource {
  readonly declarationFileName: string;
  readonly fileName: string;
  readonly name: string;
  readonly text: string;
}

export function factoryKey(entry: string, specifier: string, name: string) {
  return JSON.stringify([entry, specifier, name]);
}
