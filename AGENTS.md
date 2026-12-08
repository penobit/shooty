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

# Commiting Changes

DO NOT commit unless the user explicitly asks you to. and when they ask you to do so do it once only, not after each change, do not commit on your own. do not assume you have to commit.

Always run `bun lint` and `bun format` before commiting and reading the changes.
IMPORTANT: NEVER commit before running `bun format` and `bun lint`

always read all of the changes by git including modified files, new/untracked files, deleted files, etc.
do not let any changed/created/deleted file remain in the git repository, commit them all.

if the changes are not related to a specific feature or bug fix, group the changes based on the nature of the change and make multiple commits, one for each change.

Use the following format for commit messages:

```
<type>(<scope>): <subject>

- <list of changes>
```

Where type is one of:

- feat: A new feature
- fix: A bug fix
- docs: Documentation only changes
- style: Changes that do not affect the meaning of the code (white-space, formatting, missing semi-colons, etc)
- refactor: A code change that neither fixes a bug nor adds a feature
- perf: A code change that improves performance
- test: Adding missing tests or correcting existing tests
- build: Changes that affect the build system or external dependencies (example scopes: gulp, broccoli, npm)
- ci: Changes to our CI configuration files and scripts (example scopes: Travis, Circle, BrowserStack, SauceLabs)
- chore: Other changes that don't modify src or test files
- revert: Reverts a previous commit
- refactor: A code change that neither fixes a bug nor adds a feature

The list of changes should be a bulleted list of changes, each on a new line.

Send back the commit message(s) to the user after commiting in a code block.

NEVER use Co-Authored-By: Claude <noreply@anthropic.com> or any other thing like that in the commit message.
