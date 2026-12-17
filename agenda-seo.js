(function () {
  "use strict";
  function languageURL(language, root) {
    return new URL(language === "es" ? "es/" : "./", root).href;
  }
  function shareURL(id, language, settings) {
    const config = settings || JSON.parse(document.getElementById("agenda-seo-config")?.textContent || "{}");
    const base = language === "es" ? config.languages?.es?.canonicalUrl : config.brandUrl;
    return new URL("#" + encodeURIComponent(id), base || "https://tastecali.com/").href;
  }
  function shortSharePath(occurrenceId, language) {
    const parts = /^tc-([0-9a-f]{8})-([0-9a-f]{4})-(?:[0-9a-f]{4}-){2}[0-9a-f]{12}(?:-20(\d{2})-(\d{2})-(\d{2}))?$/.exec(occurrenceId);
    if (!parts) return null;
    const [, first, second, year, month, day] = parts;
    const slug = first + second + (year ? '-' + year + month + day : '');
    return "p/" + (language === "es" ? "es" : "en") + "/" + slug + "/";
  }
  function shareMessage(title, occurrenceId, language, base) {
    const locale = language === "es" ? "es" : "en";
    const path = shortSharePath(occurrenceId, locale);
    if (!path) return null;
    const settings = base ? null : JSON.parse(document.getElementById("agenda-seo-config")?.textContent || "{}");
    const url = new URL(path, base || settings.brandUrl).href;
    const manicero = /^tc-(?:d3c66c34-2008-49d3-8a37-0e3a5d8c7112|92fb4050-ad7d-44de-8eab-11218f122102)-20\d{2}-\d{2}-\d{2}$/.test(occurrenceId);
    const name = title.replace(/\s+/g, " ").trim();
    const question = locale === "es" ? "¿Vamos a " + name + "?"
      : manicero ? "Want to join for a Salsa Caleña class at El Manicero?"
      : "Want to go to " + name + "?";
    const invitation = locale === "es" ? "Mira el plan en Taste Cali: " : "Here’s the plan on Taste Cali: ";
    return {url, text: question + "\n" + invitation + url};
  }
  function init() {
    const source = document.getElementById("agenda-seo-config");
    if (!source) return null;
    const config = JSON.parse(source.textContent);
    const base = document.querySelector("base");
    const root = new URL("./", document.baseURI).href;
    // Pin the asset base before changing history from / to /es/ or back.
    if (base) base.href = root;
    function localeFromURL() {
      return location.pathname.startsWith(new URL("es/", root).pathname) ? "es" : "en";
    }
    function apply(language, navigate = false) {
      const locale = language === "es" ? "es" : "en";
      const entry = config.languages[locale];
      document.documentElement.lang = locale;
      document.title = entry.title;
      const metadata = {
        'meta[name="description"]': entry.description,
        'meta[property="og:title"]': entry.title,
        'meta[property="og:description"]': entry.description,
        'meta[property="og:url"]': entry.canonicalUrl,
        'meta[property="og:locale"]': entry.ogLocale,
        'meta[property="og:locale:alternate"]': config.languages[locale === "es" ? "en" : "es"].ogLocale,
        'meta[property="og:image:alt"]': entry.shareImageAlt,
        'meta[name="twitter:title"]': entry.title,
        'meta[name="twitter:description"]': entry.description,
        'meta[name="twitter:image:alt"]': entry.shareImageAlt,
      };
      for (const [selector, content] of Object.entries(metadata)) {
        const node = document.querySelector(selector);
        if (node) node.setAttribute("content", content);
      }
      document.querySelector('link[rel="canonical"]')?.setAttribute("href", entry.canonicalUrl);
      const schema = document.getElementById("taste-cali-schema");
      if (schema) schema.textContent = JSON.stringify(entry.schema);
      for (const control of document.querySelectorAll("[data-language-choice]")) {
        control.href = languageURL(control.dataset.languageChoice, root);
      }
      if (navigate) {
        const target = new URL(languageURL(locale, root));
        target.search = location.search;
        target.hash = location.hash;
        if (target.href !== location.href) history.pushState(null, "", target.href);
      }
    }
    return {language: localeFromURL(), localeFromURL, apply};
  }
  const api = {languageURL, shareURL, shortSharePath, shareMessage, init};
  if (typeof module === "object" && module.exports) module.exports = api;
  else globalThis.TasteCaliSEO = api;
})();
