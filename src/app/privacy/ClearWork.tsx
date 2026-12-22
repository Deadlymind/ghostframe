"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { clearWork, countKept, projectKey } from "@/editor/keep";
import { plural, t } from "@/i18n";
import { readKey } from "@/kit";
import { useLocale } from "@/use-locale";

type State = "reading" | "nothing" | "something" | "cleared" | "refused";

/** Says what is kept on this device, and removes it. */
export function ClearWork() {
  useLocale();
  const [photos, setPhotos] = useState<number | null>(null);
  const [state, setState] = useState<State>("reading");
  const [asking, setAsking] = useState(false);
  const id = useId();
  const status = useRef<HTMLParagraphElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const question = useRef<HTMLDivElement>(null);
  useEffect(() => {
    Promise.all([readKey(projectKey), countKept()])
      .then(([project, count]) => {
        setPhotos(count);
        setState(project || count ? "something" : "nothing");
      })
      .catch(() => setState("refused"));
  }, []);
  // The question is taller than the button it replaces, and all of it has to be on the screen.
  useEffect(() => {
    if (!asking) return;
    question.current?.querySelector("button")?.focus({ preventScroll: true });
    question.current?.scrollIntoView({ block: "nearest" });
    return () => (start.current?.disabled ? status : start).current?.focus();
  }, [asking]);
  const clear = async () => {
    try {
      await clearWork();
      setState("cleared");
    } catch {
      setState("refused");
    }
    setAsking(false);
  };
  const words = {
    reading: t("Looking for saved work"),
    nothing: t("There is no saved work on this device."),
    something: photos ? plural(photos, "A project with {count} photo of yours is kept on this device.", "A project with {count} photos of yours is kept on this device.") : t("A project with the sample photos is kept on this device."),
    cleared: t("Your saved work is gone from this device."),
    refused: t("This browser does not let the page keep or read anything."),
  }[state];
  return (
    <>
      <p ref={status} role="status" tabIndex={-1}>
        {words}
      </p>
      {asking ? (
        <div ref={question} className="article-question">
          <p id={id}>The project and its photos will be gone for good. If you may need them again, save the project in the editor first.</p>
          <div className="article-actions">
            <button type="button" className="btn" aria-describedby={id} onClick={() => setAsking(false)}>
              Keep it
            </button>
            {/* The second click of a double click is no answer. */}
            <button type="button" className="btn primary" aria-describedby={id} onClick={(event) => event.detail < 2 && void clear()}>
              <Trash2 size={18} strokeWidth={2} aria-hidden="true" />
              Clear it for good
            </button>
          </div>
        </div>
      ) : (
        <div className="article-actions">
          <button ref={start} type="button" className="btn" disabled={state !== "something"} onClick={() => setAsking(true)}>
            <Trash2 size={18} strokeWidth={2} aria-hidden="true" />
            Clear saved work
          </button>
        </div>
      )}
    </>
  );
}
