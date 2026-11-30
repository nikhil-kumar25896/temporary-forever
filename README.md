# Temporary Forever

Find the oldest workaround in a Git repository and give it a birthday card.

![A birthday card for a six-year-old comment that was supposed to last a weekend](examples/birthday.png)

## Try it

Clone the repo, then run this from its directory with Node.js 20+:

```sh
node bin/temporary-forever.mjs --demo --card birthday.png
```

The demo uses a fictional checkout service. The card is a PNG you can open or share.

## Scan a real repository

With Git installed, point the CLI at a local checkout:

```sh
node bin/temporary-forever.mjs ../your-project
node bin/temporary-forever.mjs ../your-project --card oldest-workaround.png
```

For a command you can run from any checkout, install this clone once:

```sh
npm install --global .
temporary-forever
```

| Option | Effect |
| --- | --- |
| `--limit N` | Show the oldest N comments. The default is five. |
| `--json` | Write structured findings with paths, line numbers, original text, author timestamps and commit IDs to stdout. |
| `--card FILE.png` | Save a birthday card for the oldest match. Choose a new filename each time. |
| `--demo` | Run the six-year birthday example anywhere. |
| `--help` | Show usage. |

A scan with no matches succeeds and produces an empty findings list in JSON mode. Card files are created only when a match exists. The CLI and image renderer have no third-party dependencies. A full local clone works offline.

## What counts as temporary?

The scanner checks committed source at `HEAD` for comments containing words such as `TODO`, `FIXME`, `temporary`, `workaround`, `temp fix`, and `remove after`. It checks comment delimiters for common languages including JavaScript, TypeScript, Python, Go, shell, SQL, HTML, and CSS. A lightweight lexer skips quoted examples and common generated or vendored paths. Unusual language syntax can produce missed matches or false positives.

Git blame supplies the author date of the commit responsible for the current line. Editing a comment can reset its age, and shallow clones have limited history. Findings are ordered oldest first, with path and line number breaking ties. Birthday numbers use completed calendar years in UTC. Younger comments get their age in months or days.

The card includes the repo name, filename, and a quote from the selected comment. Long text is abbreviated on the card. Characters outside the bitmap font are shown as code points. The JSON report preserves the full text.

## Run the tests

```sh
npm test
```
