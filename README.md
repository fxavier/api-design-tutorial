# API Design, end to end

An interactive tutorial built from the 42 slides in the parent folder: 33 modules, 4 playgrounds,
checked exercises, quizzes and a glossary. One running example, the Baobab shop.

## Open it

- **Without installing anything:** double-click `offline/index.html`. Everything is in that one file, fonts included.
- **For development:** `npm install`, then `npm run dev`.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm test` | Tests for the simulators and for all content (needs Node 22.18 or later) |
| `npm run build` | Type check and static site in `dist/`, for any host or subfolder |
| `npm run build:offline` | Rebuilds `offline/index.html` |

Progress, quiz scores and solved exercises are kept in the browser's `localStorage`.
The file on disk and the development server each keep their own.

## Where things are

| Path | Contents |
|---|---|
| `src/content/modules/*.md` | The modules, one file each, ordered by the number in the name |
| `src/content/glossary.ts` | Glossary terms |
| `src/engine/` | Simulators in plain TypeScript, without React |
| `src/labs/` | The interface of each simulator, registered in `widgets.tsx` |
| `src/lib/parse.ts` | Reads the module format |

## Writing a module

Front matter: `title`, `part` (1 to 8), `slides`, `minutes`, `summary`. Then Markdown with paragraphs, `##` and `###`
headings, lists, tables and fenced code. A fence whose title starts with `+` becomes a tab of the previous block.
`[[term]]` opens a glossary definition, and `[text](#/m/slug)` links to a module.

```text
:::note tip Title            tip, warn, slide (corrects a slide) or case (a story from the shop)
:::seq Title                 sequence diagram:  A > B: call    A < B: reply    A x B: lost
:::flow Title                one box per line:  Name | description
:::widget limiter            any id from src/labs/widgets.tsx
:::interview Question        the model answer, folded
:::quiz                      ? question   + right   - wrong   = explanation
:::exercise write Title      --start lang, --check label :: /regex/, --forbid ..., --hint, --solution, --why
:::exercise classify Title   --item text => bucket :: reason
:::exercise order Title      --step, in the right order
```

Each block ends with `:::` on its own line. `npm test` checks that every solution passes its own checks, every starting
text fails them, and all links, terms and widgets exist.

## Limits worth knowing

- The APIs, attacks and networks are simulations that run in the page. Nothing is sent anywhere.
- "Write it" exercises are checked with patterns, not by a compiler. An unusual but correct answer can be refused,
  so compare it with the solution.
- `src/engine/crypto.ts` is for teaching. Do not use it in a service.
