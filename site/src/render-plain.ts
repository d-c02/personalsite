// Renders content.json to static HTML at build time, so the plain view is in
// the served HTML itself (readable by crawlers, ATS, link previews, no-JS).

import { escapeHtml as esc, gameUrl, markdown, type SiteContent } from "./content";

export function renderPlain(c: SiteContent): string {
  const work = c.work
    .map(
      (w) => `
      <li>
        <h3>${esc(w.role)}, ${esc(w.org)}</h3>
        <p class="meta">${esc(w.dates)}</p>
        <p>${esc(w.summary)}</p>
      </li>`,
    )
    .join("");

  const links = c.links
    .map((l) => `<li><a href="${esc(l.url)}">${esc(l.label)}</a></li>`)
    .join("");

  const games = c.games
    .map(
      (g) => `
      <li>
        <a href="${esc(gameUrl(g))}">${esc(g.title)}</a>
        <p>${esc(g.summary)}</p>
      </li>`,
    )
    .join("");

  return `
    <header>
      <h1>${esc(c.name)}</h1>
      <p><a href="${esc(c.resume)}">Resume (PDF)</a></p>
    </header>
    <section>
      <h2>About</h2>
      ${markdown(c.about)}
    </section>
    <section>
      <h2>Work history</h2>
      <ul>${work}</ul>
    </section>
    <section>
      <h2>Games</h2>
      <ul>${games}</ul>
    </section>
    <section>
      <h2>Links</h2>
      <ul>${links}</ul>
    </section>`;
}
