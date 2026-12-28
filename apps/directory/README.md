# rox.directory

A small site of its own: a home page and one page for each of the six products
of Rox Directory. One Cloudflare Worker without storage or secrets returns ready
HTML. The catalog of extensions is a part of the main site
(`apps/marketing`, `/plugins`), this site links to it.

| File | Contents |
| --- | --- |
| `src/content.ts` | Texts, states and templates of the products |
| `src/examples.ts` | The worked example of each product, with made-up data |
| `src/pages.ts` | The pages as HTML |
| `src/site.css`, `src/site.js` | Styles and the few controls (copy, profile example, menu) |
| `src/worker.ts` | Addresses, redirects, headers |
| `../../tooling/site_sign_in` | Recognizes a visitor who is signed in to Rox |

## Texts

- A product that is not open says so: its state, its limits, and the future tense
  in the description. When it opens, change `state`, the limits and the steps
  together.
- Everything inside an example is made up and the page says so. Real results get
  a page with their method, not a place in an example.
- The words follow the product line of Rox.

## Commands

```sh
bun run dev          # http://localhost:8790
bun run test
bun run build        # dist/worker.js, one file
bun run check:live   # compares https://rox.directory with this checkout
```

## Publishing

Publishing is done by hand and needs approval.

1. `bun run test`, then `bun run build` on the merged commit.
2. In Cloudflare, put `dist/worker.js` into the Worker `rox-directory` and deploy.
   On the first publish, look at the DNS records of the domain, then add the
   custom domains `rox.directory` and `www.rox.directory` in the settings of the
   Worker. The mail records stay as they are.
3. `bun run check:live`. A difference means that the publish is not complete or
   that something else on the domain changes the answers.

To go back, choose the previous version of the Worker under Deployments. To close
the site, remove its two custom domains.
