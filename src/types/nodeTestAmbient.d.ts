declare module 'node:test' {
  export default function test(name: string, fn: () => void | Promise<void>): void;
}

declare module 'node:assert/strict' {
  const assert: {
    equal<T>(actual: T, expected: T, message?: string): void;
    notEqual<T>(actual: T, expected: T, message?: string): void;
    deepEqual<T>(actual: T, expected: T, message?: string): void;
    ok(value: unknown, message?: string): asserts value;
    match(value: string, regExp: RegExp, message?: string): void;
    doesNotMatch(value: string, regExp: RegExp, message?: string): void;
    throws(fn: () => unknown, error?: RegExp | Error | ((err: unknown) => boolean)): void;
    rejects(
      fn: (() => Promise<unknown>) | Promise<unknown>,
      error?: RegExp | Error | ((err: unknown) => boolean)
    ): Promise<void>;
  };
  export default assert;
}
