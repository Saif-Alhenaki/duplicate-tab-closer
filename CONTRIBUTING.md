# Contributing

Thanks for helping make Duplicate Tab Closer better. Small fixes and clear bug reports are both very welcome.

## Report a missed or wrong match

Open an issue with the **Wrong or missed match** form. Please give:

- the two addresses, A and B
- whether you expected the **same page** or **different pages**
- your browser and its version

A wrong match (two different pages treated as one) matters most, because it can close a page someone needed. A missed match only leaves a duplicate open.

Before you post, remove private parts from the addresses: tokens, emails, session ids and anything else you would not share.

## Add a site rule

Site rules live in one table, `SITE_RULES`, in `matcher.js`. The first rule whose `match` fits the host is used. A rule can:

- rewrite the host, path or hash (`rewrite`)
- keep only some parameters (`keepOnly`, set inside `rewrite`)
- drop extra parameters on that site (`drop`)
- keep all parameters (`keepAllParams`)

The YouTube rule in `matcher.js` is a good example to copy from.

Every rule change comes with at least one `"same"` and one `"different"` pair in `test/url-cases.json`. Each pair has a short `"why"`:

```json
{"a":"https://youtu.be/abc123","b":"https://www.youtube.com/watch?v=abc123","expect":"same","why":"short link is the same video"}
```

## Before a pull request

```
npm install
npm run check   # type checks + every URL case, must pass
npm run lint    # for manifest or packaging changes
npm run e2e     # optional browser test in Chromium and Firefox (see dev/e2e/run.mjs)
```

## House rules

- No new permissions.
- No network requests, remote code or analytics.
- Every text a user sees goes in both `_locales/en/messages.json` and `_locales/ar/messages.json`.
- When unsure, two addresses are different pages.
- Small pull requests, one change each.

## License

Duplicate Tab Closer is [MIT](LICENSE) licensed, and your contributions are under the same license.
