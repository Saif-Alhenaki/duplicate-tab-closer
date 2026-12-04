// @ts-check
/*
 * matcher.js — decides when two tab addresses are "the same page".
 *
 * A plain script with no browser API. The extension loads it before
 * background.js, and the Node test (test/check-urls.mjs) loads this same file
 * with node:vm, so what the tests check is exactly what ships.
 *
 * The golden rule: when unsure, two addresses are DIFFERENT pages.
 * A missed duplicate costs nothing; a wrong match can close a page the user
 * needed. So every rule here only removes things that are known not to change
 * the page.
 *
 * To teach the extension about a new site, add an entry to SITE_RULES below.
 */

/**
 * Parameters that only track where a click came from. They are dropped on
 * every site. Names are compared in lower case.
 * Generic words that are real content on many sites (source, src, from, ref,
 * ref_url, referrer, campaign, campaignid, share_token, share_id, trk, si, t,
 * s …) are NOT here: they are only dropped inside a site rule where they are
 * known tracking.
 */
const TRACKING_PARAMS = new Set([
  // Google Analytics and Ads
  "gclid", "gclsrc", "dclid", "wbraid", "gbraid", "srsltid", "_ga", "_gl",
  "ga_source", "ga_medium", "ga_campaign", "ga_term", "ga_content",
  // Meta / Facebook
  "fbclid", "fb_action_ids", "fb_action_types", "fb_ref", "fb_source",
  // Microsoft / Bing
  "msclkid",
  // Yandex
  "yclid", "ymclid", "_openstat",
  // Mailchimp
  "mc_cid", "mc_eid",
  // HubSpot
  "_hsenc", "_hsmi", "hsctatracking", "__hssc", "__hstc", "__hsfp",
  // Instagram, TikTok, Twitter / X, LinkedIn
  "igshid", "igsh", "ttclid", "twclid", "li_fat_id", "trkcampaign", "trkinfo",
  // Vero, Marketo, Klaviyo, ConvertKit, dotdigital, Bronto
  "vero_id", "vero_conv", "mkt_tok", "_kx", "ck_subscriber_id", "dm_i", "_bta_tid", "_bta_c",
  // Adobe / Omniture / Webtrekk
  "wt_mc", "wt_zmc", "s_kwcid", "ef_id", "s_cid",
  // Matomo / Piwik (only the known names: a bare pk_ prefix can be a real id)
  "pk_campaign", "pk_kwd", "pk_keyword", "pk_source", "pk_medium", "pk_content", "pk_cid",
  // Affiliate networks and Pinterest
  "irclickid", "irgwc", "rb_clickid", "epik",
  // Yahoo consent redirects
  "guccounter", "guce_referrer", "guce_referrer_sig",
  // Alibaba and Twitter share links
  "spm", "ref_src",
  // Branch links
  "_branch_match_id",
]);

/** Prefixes whose parameters are always tracking. */
const TRACKING_PREFIXES = ["utm_", "mtm_", "hsa_", "gad_", "oly_"];

/**
 * Sites that switch pages with the part after "#". On these the hash is always
 * kept, so Gmail's #inbox and #sent stay different pages.
 * A host here also covers its sub-domains.
 */
const HASH_ROUTED_HOSTS = [
  "mail.google.com", "keep.google.com", "groups.google.com", "contacts.google.com",
  "app.diagrams.net", "embed.diagrams.net", "draw.io",
  "web.telegram.org", "web.skype.com", "mega.nz",
  "outlook.live.com", "outlook.office.com", "outlook.office365.com",
  "icloud.com", "mail.zoho.com", "excalidraw.com",
  // Cloud consoles: #home and #allservices, #Instances: and #Volumes: are pages
  "portal.azure.com", "entra.microsoft.com", "intune.microsoft.com", "admin.microsoft.com",
  "console.aws.amazon.com",
  // SAP Fiori launchpads: #Shell-home and #SalesOrder-display are apps
  "ondemand.com", "cloud.sap",
];

/** True for a host in HASH_ROUTED_HOSTS or one of its sub-domains. */
const isHashRoutedHost = hostIn(...HASH_ROUTED_HOSTS);

/**
 * @typedef {Object} Param
 * @property {string} name   the name as written (percent-encoding tidied)
 * @property {string | null} value  the value as written, or null for a bare flag like ?print
 * @property {string} id     the decoded lower-case name that rules compare
 */

/**
 * The pieces of an address that the site rules may change.
 * @typedef {Object} Parts
 * @property {string} host   lower case, without a leading www. or m.
 * @property {string} path   case kept, one trailing slash removed
 * @property {Param[]} params
 * @property {string} hash   without the "#"; text highlights (:~:) already removed
 * @property {string[] | null} keepOnly  set by a rule: keep only these parameters
 *                                       ("as_*" keeps every name starting with as_)
 */

/**
 * @typedef {Object} SiteRule
 * @property {string} name
 * @property {RegExp | ((host: string) => boolean)} match  which hosts the rule covers
 * @property {(p: Parts) => void} [rewrite]  change the host, path, hash or keepOnly
 * @property {string[]} [drop]       extra parameters to drop on this site
 * @property {boolean} [keepAllParams]  true: never drop any parameter on this site
 */

/**
 * Hosts named here, and their sub-domains.
 * @param {...string} names
 * @returns {(host: string) => boolean}
 */
function hostIn(...names) {
  return (host) => names.some((n) => host === n || host.endsWith("." + n));
}

/** Google and Amazon live on many country domains: google.com, google.co.uk, google.com.sa, google.de … */
const COUNTRY_DOMAIN = "(?:com|[a-z]{2}|co\\.[a-z]{2}|com\\.[a-z]{2})";

/**
 * Site rules. The first rule whose match fits the host is used.
 * @type {SiteRule[]}
 */
const SITE_RULES = [
  {
    // youtu.be/ID, /shorts/ID, /live/ID and music.youtube.com/watch are all
    // youtube.com/watch?v=ID. On a watch page only the video id matters.
    name: "YouTube",
    match: hostIn("youtube.com", "youtu.be"),
    rewrite(p) {
      let m;
      if (p.host === "youtu.be" && (m = /^\/([^/]+)$/.exec(p.path))) {
        p.host = "youtube.com";
        p.path = "/watch";
        p.params.unshift(makeParam("v", m[1]));
      } else if ((m = /^\/(?:shorts|live)\/([^/]+)$/.exec(p.path))) {
        p.path = "/watch";
        p.params.unshift(makeParam("v", m[1]));
      }
      if (p.host === "music.youtube.com" && p.path === "/watch") p.host = "youtube.com";
      if (p.host === "youtube.com" && p.path === "/watch") p.keepOnly = ["v"];
    },
    drop: ["si", "feature", "pp", "ab_channel"],
  },
  {
    // A Google search is its words (q), its tab (tbm, udm), its filters (tbs)
    // and its result page (start). Everything else is session noise.
    name: "Google search",
    match: new RegExp("^google\\." + COUNTRY_DOMAIN + "$"),
    rewrite(p) {
      // Language, region, SafeSearch, result count and the advanced-search
      // fields (as_*) change the results too, so they are kept.
      if (p.path === "/search") {
        p.keepOnly = [
          "q", "tbm", "udm", "tbs", "start", "hl", "gl", "lr", "cr", "safe", "num",
          "filter", "nfpr", "ibp", "uule", "tbo", "as_*",
        ];
      }
    },
  },
  {
    // One Docs, Sheets, Slides or Drive file, whether it ends in /edit, /view,
    // /preview or nothing. authuser (another account), resourcekey, Docs tab=
    // and Sheets #gid= (another sheet) are kept on purpose.
    name: "Google Docs, Sheets, Slides and Drive",
    match: hostIn("docs.google.com", "drive.google.com"),
    rewrite(p) {
      const m =
        /^(\/(?:document|spreadsheets|presentation|drawings)(?:\/u\/\d+)?\/d\/[^/]+)(?:\/(?:edit|view|preview))?$/.exec(p.path) ||
        (p.host === "drive.google.com" ? /^(\/file(?:\/u\/\d+)?\/d\/[^/]+)(?:\/(?:edit|view|preview))?$/.exec(p.path) : null);
      if (m) p.path = m[1];
      // A heading link inside a document is still the same document.
      if (p.path.startsWith("/document/") && p.hash.startsWith("heading=")) p.hash = "";
    },
    drop: ["usp", "ouid", "rtpof", "sd", "pli"],
  },
  {
    // A product page is its ASIN: amazon.<country>/dp/ASIN. Names in the path,
    // ref= parts and every parameter are shopping-trail noise.
    name: "Amazon",
    match: new RegExp("^amazon\\." + COUNTRY_DOMAIN + "$"),
    rewrite(p) {
      const m = /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Za-z0-9]{10})(?:\/|$)/.exec(p.path);
      if (m) {
        p.path = "/dp/" + m[1];
        p.params = [];
        p.hash = "";
      }
    },
  },
  {
    name: "X / Twitter",
    match: /^(?:mobile\.)?(?:twitter|x)\.com$/,
    rewrite(p) {
      p.host = "x.com";
    },
    drop: ["s", "t", "ref_src", "ref_url"],
  },
  {
    // www., old., new., np. and m. are the same posts in another look.
    name: "Reddit",
    match: /^(?:(?:old|new|np)\.)?reddit\.com$/,
    rewrite(p) {
      p.host = "reddit.com";
    },
    drop: ["share_id", "rdt", "ref", "ref_campaign", "ref_source"],
  },
  {
    // en.m.wikipedia.org is the mobile look of en.wikipedia.org.
    name: "Wikipedia and sister sites",
    match: /^[a-z0-9-]+\.m\.(?:wikipedia|wiktionary|wikibooks|wikiquote|wikisource|wikinews|wikiversity|wikivoyage|wikimedia|wikidata|mediawiki)\.org$/,
    rewrite(p) {
      p.host = p.host.replace(".m.", ".");
    },
  },
  { name: "Instagram", match: hostIn("instagram.com"), drop: ["igsh", "igshid"] },
  {
    name: "TikTok",
    match: hostIn("tiktok.com"),
    drop: ["_r", "_t", "is_from_webapp", "sender_device", "is_copy_url"],
  },
  { name: "Facebook", match: hostIn("facebook.com"), drop: ["mibextid", "__tn__", "__cft__[0]"] },
  { name: "LinkedIn", match: hostIn("linkedin.com"), drop: ["trk", "rcm", "trackingid", "lipi"] },
  { name: "Spotify", match: hostIn("open.spotify.com"), drop: ["si", "nd"] },
  {
    // ?ref= on GitHub is a branch or tag, so nothing is ever dropped here.
    // This is why risky words like ref are not in the global list.
    name: "GitHub",
    match: hostIn("github.com"),
    keepAllParams: true,
  },
];

/**
 * Addresses that are never grouped: browser and extension pages, blank tabs,
 * and data/blob/javascript addresses.
 */
const SKIPPED_PREFIXES = [
  "chrome://", "chrome-extension://", "chrome-search://", "chrome-untrusted://",
  "edge://", "brave://", "opera://", "vivaldi://", "devtools://",
  "about:", "moz-extension://", "resource://", "view-source:",
  "data:", "blob:", "javascript:",
];

/**
 * True when a tab with this address is never counted or closed.
 * @param {string | undefined} url
 */
function isSkippable(url) {
  if (!url) return true;
  const lower = url.toLowerCase();
  return SKIPPED_PREFIXES.some((p) => lower.startsWith(p));
}

/**
 * Tidies percent-encoding: hex digits in upper case, and encoded letters,
 * digits and - . _ ~ written plainly. %d8%b3, %D8%B3 and the raw letter (which
 * the URL parser turns into %D8%B3) all end up the same.
 * @param {string} s
 */
function tidyPercent(s) {
  return s.replace(/%([0-9a-fA-F]{2})/g, (_, hex) => {
    const c = parseInt(hex, 16);
    const plain =
      (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) ||
      c === 0x2d || c === 0x2e || c === 0x5f || c === 0x7e;
    return plain ? String.fromCharCode(c) : "%" + hex.toUpperCase();
  });
}

/** @param {string} s */
function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * @param {string} name
 * @param {string | null} value
 * @returns {Param}
 */
function makeParam(name, value) {
  const n = tidyPercent(name);
  return { name: n, value: value === null ? null : tidyPercent(value), id: safeDecode(n).toLowerCase() };
}

/**
 * Splits a query string by hand (not URLSearchParams) so that + and %20, or
 * / and %2F, stay different: some sites treat them differently.
 * @param {string} search  the query without the "?"
 */
function parseParams(search) {
  /** @type {Param[]} */
  const out = [];
  for (const piece of search.split("&")) {
    if (piece === "") continue;
    const eq = piece.indexOf("=");
    out.push(eq < 0 ? makeParam(piece, null) : makeParam(piece.slice(0, eq), piece.slice(eq + 1)));
  }
  return out;
}

/** @param {string} id */
function isTrackingParam(id) {
  return TRACKING_PARAMS.has(id) || TRACKING_PREFIXES.some((p) => id.startsWith(p));
}

/**
 * True when the hash picks a view or holds app state rather than naming a spot
 * on the page: #/inbox, #!/user, #@name, #view=2, #a/b, #x?y, #a&b,
 * #Instances:sort=id, #pako:eNp…, #(state), #{json}, an encoded ASCII sign
 * (%7B, %22 …), a data blob (25+ characters without - _ or .) or anything
 * very long. Encoded non-ASCII letters (an Arabic anchor) and slugs like
 * #how-to-install stay plain anchors.
 * @param {string} hash
 */
function isRouteHash(hash) {
  const text = safeDecode(hash);
  return (
    /^[/!@]/.test(hash) ||
    /[/=?&:,()~+;{}[\]$]/.test(hash) ||
    /%[0-7][0-9A-F]/.test(hash) ||
    /[^-_.]{25,}/.test(text) ||
    text.length > 100
  );
}

/**
 * True for paths where a web app usually lives and switches views by hash:
 * the site's root (example.com/#inbox), /index.html, and SAP Fiori launchpads.
 * @param {string} path  already without its trailing slash
 */
function isAppPath(path) {
  return path === "" || /^\/index\.html?$/i.test(path) || /\/(?:flp|FioriLaunchpad\.html)$/i.test(path);
}

/**
 * The page key of an address: two addresses are the same page exactly when
 * their keys are equal. Never throws; an address it can't read is its own key.
 * @param {string} url
 * @returns {string}
 */
function matchKey(url) {
  /** @type {URL} */
  let u;
  try {
    u = new URL(url);
  } catch {
    return "raw:" + url;
  }
  const scheme = u.protocol;
  if (scheme !== "http:" && scheme !== "https:" && scheme !== "file:") return "raw:" + url;

  // Host: already lower case from the URL parser. Drop a trailing dot, then a
  // leading www. and m. (only when a real domain is left behind; never for a
  // file share's computer name).
  let host = u.hostname.replace(/\.$/, "");
  if (scheme !== "file:") {
    if (host.startsWith("www.") && host.indexOf(".", 4) > 0) host = host.slice(4);
    if (host.startsWith("m.") && host.indexOf(".", 2) > 0) host = host.slice(2);
  }

  // Path: case kept; one trailing slash means nothing (and "/" equals "").
  let path = tidyPercent(u.pathname);
  if (path.endsWith("/")) path = path.slice(0, -1);

  // Hash: a text highlight (#:~:text=…) never changes the page.
  let hash = tidyPercent(u.hash.slice(1));
  const highlight = hash.indexOf(":~:");
  if (highlight >= 0) hash = hash.slice(0, highlight);

  /** @type {Parts} */
  const p = { host, path, params: parseParams(u.search.slice(1)), hash, keepOnly: null };

  const rule = scheme === "file:" ? undefined : SITE_RULES.find((r) =>
    typeof r.match === "function" ? r.match(p.host) : r.match.test(p.host));
  if (rule && rule.rewrite) rule.rewrite(p);

  // Parameters: drop empty ones (name=), then what the site rule or the
  // tracking list says. Bare flags like ?print stay.
  const keepOnly = p.keepOnly;
  const drop = rule && rule.drop ? new Set(rule.drop) : null;
  const keepAll = !!(rule && rule.keepAllParams);
  const params = p.params.filter((x) => {
    if (x.value === "") return false;
    if (keepOnly) return keepOnly.some((k) => (k.endsWith("*") ? x.id.startsWith(k.slice(0, -1)) : x.id === k));
    if (drop && drop.has(x.id)) return false;
    return keepAll || !isTrackingParam(x.id);
  });
  // Order means nothing; a stable sort keeps repeated names in their order.
  params.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const query = params.map((x) => (x.value === null ? x.name : x.name + "=" + x.value)).join("&");

  // A plain anchor (#section) is a spot on the same page; a route is a page.
  // Local files, a site's root and known hash-routed sites always keep it:
  // there #inbox and #sent may well be two views of one app.
  const keepHash =
    p.hash !== "" &&
    (scheme === "file:" || isRouteHash(p.hash) || isAppPath(p.path) || isHashRoutedHost(p.host));

  const user = u.username ? u.username + (u.password ? ":" + u.password : "") + "@" : "";
  return (
    (scheme === "file:" ? "file://" : "web://") +
    user + p.host + (u.port ? ":" + u.port : "") + p.path +
    (query ? "?" + query : "") +
    (keepHash ? "#" + p.hash : "")
  );
}

/**
 * The key two tabs must share to count as duplicates: the same page, in the
 * same kind of window (private or normal) and the same Firefox container.
 * A tab that is still loading counts by where it is going (pendingUrl).
 * @param {{ url?: string, pendingUrl?: string, incognito?: boolean, cookieStoreId?: string }} tab
 */
function groupKey(tab) {
  return (
    (tab.incognito ? "private" : "normal") + "|" +
    (tab.cookieStoreId || "") + "|" +
    matchKey(tab.pendingUrl || tab.url || "")
  );
}
