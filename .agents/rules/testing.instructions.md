---
name: 'Testing Standards'
description: 'Testing standards for unit tests in the project v.1.0.9'
---

# Testing Standards for Unit Tests

## 1. Test Framework

- Jest is available in the repository when the file `jest.config.js` exists.
- Vitest is available in the repository when the file `vitest.config.ts` exists.
- Bun test is available in the repository when the file `bunfig.toml` exists.
- Jest tests live in `test` folders. Follow the existing convention in the repository for test file placement.
- Vitest tests live in `vitest` folders. Follow the existing convention in the repository for test file placement.
- Bun test tests live in `buntest` folders. Follow the existing convention in the repository for test file placement.
- Ensure that tests are written in TypeScript and follow the ESM module format.

## 2. Test Structure

- Organize tests in files named `*.test.ts` (or `*.spec.ts` where the repository already uses it) in the `test`, `vitest`, or `buntest` folders.
- Use `describe` blocks to group related tests and `test` blocks for individual test cases.

## 3. Test Naming

- Use descriptive test names that clearly indicate the behavior being tested.
- Follow the format: `should [expected behavior] when [condition]`.

## 4. Test Data

- Use small, deterministic test data to ensure tests are reliable and easy to understand.

## 5. Test Coverage

- Aim for high test coverage, but prioritize meaningful tests over achieving 100% coverage.

## 6. Mocking with Jest

- If using Jest, use `jest.unstable_mockModule` for mocking dependencies in ESM modules.
- If using Jest, avoid using `jest.mock` as it is not compatible with ESM modules.

## 7. Running Tests

- HARD RULE: never invoke `vitest`, `bun test` (or `tsc`/`oxlint`/`oxfmt` for the typecheck/lint/format side of validation) directly, whether plain, via `npx` or via `node node_modules/...`. Always go through the matching `npm run` script or `tasks.json` task, run from the repository root (the folder of the root `package.json`).
- Run the relevant full test unit from start to finish rather than assuming isolated single-test execution is reliable.
- If only one test framework is installed, use `npm run test -- yourTest.test.ts` or `npm run test:coverage -- yourTest.test.ts` when the touched area can be validated by running the full relevant test file.
- When both Jest and Vitest are installed, use `npm run test -- yourTest.test.ts` for Jest or `npm run test:vitest -- yourTest.test.ts` for Vitest.
- When Bun test is installed, use `npm run test:bun -- yourTest.test.ts` for a file.
- Use the existing `tasks.json` test tasks for areas that require grouped test files, custom coverage targets, or custom ignore-pattern handling — this is required, not optional, when such a task exists for the touched area.
- Avoid running all tests unnecessarily to save time and tokens.

## 8. Test Assertions

- Use appropriate Jest, Vitest, or Bun test matchers for assertions (e.g., `toBe`, `toEqual`, `toThrow`).
- Ensure that assertions are clear and directly related to the behavior being tested.

## 9. Performance

- Avoid optimization in tests; focus on correctness and clarity.
- Use simple loops and structures in tests to maintain readability and performance.
- Avoid complex setups that may slow down test execution unless necessary for the behavior being tested.
- Prefer simple test cases that are easy to understand and maintain over complex ones that may be difficult to debug.
- Some tests in this repo are intentionally structured as multi-step flows, where state persists across successive steps within a single test unit. Run those test units in full, and keep each test unit isolated from other test units.

## 10. Bun Test Differences From Vitest

Check these before porting a Vitest test to `buntest` (verified on Bun 1.5.0 with `@types/bun` 1.5.0).

- Import everything from `bun:test` (`describe`, `test`, `expect`, `vi`, `mock`, `spyOn`, `type Mock`, ...) and the helpers from `@matterbridge/test-utils/buntest/setup` instead of `/vitest/setup`. Bun's `HOMEDIR` is `.cache/bun/<name>`.
- Bun's `vi` has the Vitest API used in this repo, typed in `@types/bun`, so port these calls as they are: `fn`, `spyOn`, `mocked`, `mock` / `unmock` (hoisted above the imports, as in Vitest), `hoisted`, `doMock` / `doUnmock`, `importActual` / `importMock`, `resetModules`, `waitFor` / `waitUntil`, `stubEnv` / `stubGlobal` / `unstubAllEnvs` / `unstubAllGlobals`, `setSystemTime`, `clearAllMocks` / `resetAllMocks` / `restoreAllMocks`, and the fake timers (`useFakeTimers`, `advanceTimersByTime`, `runAllTimers`, ... with their `*Async` variants).
- Keep `vi.fn` as `vi.fn`, not `mock()`: `mockReset()` and `vi.resetAllMocks()` give a `vi.fn(impl)` back its original implementation, as in Vitest, but leave a `mock(impl)` returning `undefined`.
- `mock.module(id, factory)` is not `vi.mock`: it is not hoisted. Whatever runs before the call (the static imports and any value read at import time) sees the real module; from the call on, Bun also swaps the exports of the modules already imported, so a static import then returns the mock. Use `vi.mock`, or call `mock.module` before anything reads the module (at the top level, then `await import()` the module under test).
- `.resolves` and `.rejects` are asynchronous since Bun 1.5.0, as in Vitest (up to Bun 1.4 they settled before the next line and were written without `await`). Always write `await expect(promise).resolves.toBe(x)` and `await expect(promise).rejects.toThrow(...)` in an `async` test: without `await`, the assertions on the next lines (spies, logs, state) run before the promise settles, and the matcher completes after the test body. `@types/bun` types these matchers as `Promise<void>`, so `typescript/no-floating-promises` reports a missing `await`.
- Matchers: `toEqual` / `toStrictEqual` are typed `(expected: T)` with `T` the type of the received value, so a partial object fails the typecheck: use `toMatchObject`.
- Coverage: Bun has no line-level ignore, so `/* v8 ignore ... */`, `/* istanbul ignore ... */` and `/* c8 ignore ... */` do nothing and the lines they mark count as uncovered. Cover the code, or keep the whole file out of the report with `coveragePathIgnorePatterns` in `bunfig.toml`.
- Runtime differences:
  - `fs.promises.access` resolves to `null`, not `undefined`.
  - `vi.stubGlobal` cannot replace Bun's own non-configurable globals such as `Bun`: it throws `Attempting to change configurable attribute of unconfigurable property`.
  - The `ws` package is Bun's own implementation, separate from the global `WebSocket`, and behaves as in Node: it takes the `ws` TLS options (`ca`, `cert`, `key`, `rejectUnauthorized`) and reports a rejected upgrade with the `unexpected-response` event or the error `Unexpected server response: <status>`. Bun's global `WebSocket` reads TLS material only under `tls` (`new WebSocket(url, { tls: { ca, cert, key } })`) and fails a rejected upgrade with `Expected 101 status code: <status>`.
- `pathIgnorePatterns` in `bunfig.toml` decides which files `bun test` scans: a test file it matches never runs, and `npm run test:bun -- <file>` reports that the filter matched no test files.
