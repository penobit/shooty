# Repository Guidelines

## TypeScript

- Use strict TypeScript. Do not use `any`; define an appropriate type or use `unknown` with narrowing.
- Build UI with Web Components.

## Checks and formatting

- Run linting and the TypeScript type check together with `bun lint`.
- Format code with `bun format`.

## Tests

- Write Vitest tests for new behavior and bug fixes in `*.test.ts` files.
- Run the full test suite with `bun run test`.

## Commit messages

- Do not create commits unless the user explicitly asks you to commit.
- Use the format `type(scope): title`.
- Follow the title with a bullet list describing the changes in details.
- Do not add a co-authored-by message.
- When explicitly asked to commit, include all changes made for the task, including modified, untracked, and deleted files. DO NOT COMMIT UNLESS YOU WERE ASKED TO.
