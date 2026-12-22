export const product = {
  name: "GhostFrame",
  id: "ghostframe",
  headline: "Line up before and after photos and make a time-lapse.",
  guide: "Lay two photos of the same place over each other until they match, by hand or automatically. Then save a comparison page, a video, a picture or a contact sheet.",
  url: "https://ghostframe.deadlymind.com",
  source: "https://github.com/Deadlymind/ghostframe",
  loadout: "https://deadlymind.com/en/loadout",
} as const;

export const pages = [
  { href: "/", title: "Home" },
  { href: "/editor/", title: "Editor" },
  { href: "/guide/", title: "How it works" },
  { href: "/faq/", title: "FAQ" },
  { href: "/privacy/", title: "Privacy" },
] as const;

export function pageMetadata(path: string, label: string, description: string = product.guide) {
  const title = `${label} · ${product.name}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: product.name, type: "website", images: [card] },
  };
}
/** The picture that shows up when somebody shares a link. Drawn from e2e/social-card.html. */
export const card = { url: "/social/en.png", width: 1200, height: 630, alt: `${product.name}: ${product.headline}` } as const;
