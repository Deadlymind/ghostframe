import type { Metadata } from "next";
import { Title } from "@/ui/Title";
import "./article.css";

export const metadata: Metadata = { title: { absolute: "Page not found · GhostFrame" }, robots: { index: false } };

export default function NotFound() {
  return (
    <article className="article lost">
      <Title apart>Page not found</Title>
      <p className="lead">This address does not line up with any page here. It may have a typing mistake in it, or the page has moved.</p>
      <p className="article-actions">
        <a href="/editor/" className="btn primary big">
          Open the editor
        </a>
        <a href="/" className="btn big">
          Home
        </a>
      </p>
    </article>
  );
}
