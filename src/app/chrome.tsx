"use client";
// The frame around every page: header, footer, menu, and the parts all apps share.
import { LampCeiling, Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { useRef } from "react";
import { DesignSwitch } from "@/design/DesignSwitch";
import { Kit, LoadoutButton } from "@/kit";
import { LanguageMenu } from "./language";
import { pages, product } from "./product";
import "./site.css";

function Frame({ children }: { children: React.ReactNode }) {
  const menu = useRef<HTMLDialogElement>(null);
  const { resolvedTheme, setTheme } = useTheme();
  const route = usePathname().replace(/\/?$/, "/");
  const links = pages.map(({ href, title }) => (
    <a key={href} href={href} aria-current={route === href ? "page" : undefined}>
      {title}
    </a>
  ));
  return (
    <>
      <a href="#workspace" className="skip">
        Skip to workspace
      </a>
      <header className="top">
        <a href="/" translate="no" className="brand">
          <img src="/kit/icons/ghostframe.svg" alt="" width={32} height={32} />
          <span>{product.name}</span>
        </a>
        <nav className="top-pages">{links.slice(1)}</nav>
        <div className="top-actions">
          <DesignSwitch here="new" />
          <LanguageMenu />
          <button type="button" className="icon-button lamp" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
            <LampCeiling size={21} strokeWidth={1.9} aria-hidden="true" />
            {/* The style sheet shows the one that applies, so the right name is there before any script runs. */}
            <span className="lamp-name when-light">Dark theme</span>
            <span className="lamp-name when-dark">Light theme</span>
          </button>
          <button type="button" className="icon-button top-menu" aria-label="Menu" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}>
            <Menu size={22} strokeWidth={1.9} aria-hidden="true" />
          </button>
          <LoadoutButton />
        </div>
      </header>
      <main id="workspace" tabIndex={-1}>
        {children}
      </main>
      <footer className="bottom">
        <p>Your photos stay on this device.</p>
        <nav aria-label="More">
          <a href="/privacy/">Privacy</a>
          <a href="/faq/">FAQ</a>
          <a href={product.source} target="_blank" rel="noreferrer">
            Source on GitHub
          </a>
          <a href={product.loadout} target="_blank" rel="noreferrer" translate="no">
            Loadout
          </a>
        </nav>
      </footer>
      <dialog ref={menu} className="menu" aria-label="Menu" onClick={(event) => event.target === event.currentTarget && menu.current?.close()}>
        <button type="button" className="icon-button" aria-label="Close" onClick={() => menu.current?.close()}>
          <X size={22} strokeWidth={1.9} aria-hidden="true" />
        </button>
        <nav>{links}</nav>
        <DesignSwitch here="new" row className="menu-design" />
      </dialog>
    </>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange>
      <Frame>{children}</Frame>
      <Kit app={product.id} pages={pages} />
    </ThemeProvider>
  );
}
