"use client";
import { Title } from "@/ui/Title";
import "./article.css";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <article className="article lost">
      <Title apart>Something slipped</Title>
      <p className="lead">The page stopped because of a mistake in the app. Your photos and your saved work are still on this device.</p>
      <p className="article-actions">
        <button type="button" className="btn primary big" onClick={reset}>
          Try again
        </button>
      </p>
    </article>
  );
}
