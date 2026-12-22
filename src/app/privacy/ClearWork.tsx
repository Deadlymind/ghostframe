"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { clearWork, countKept, projectKey } from "@/editor/keep";
import { plural, t } from "@/i18n";
import { readKey } from "@/kit";
import { useLocale } from "@/use-locale";

type State = "reading" | "nothing" | "something" | "asking" | "cleared" | "refused";

/** Says what is kept on this device, and removes it. */
export function ClearWork() {
  useLocale();
  const [photos, setPhotos] = useState<number | null>(null);
  const [state, setState] = useState<State>("reading");
  useEffect(() => {
    Promise.all([readKey(projectKey), countKept()])
      .then(([project, count]) => {
        setPhotos(count);
        setState(project || count ? "something" : "nothing");
      })
      .catch(() => setState("refused"));
  }, []);
  const clear = async () => {
    try {
      await clearWork();
      setState("cleared");
    } catch {
      setState("refused");
    }
  };
  const words = {
    reading: t("Looking for saved work"),
    nothing: t("There is no saved work on this device."),
    something: photos ? plural(photos, "A project with {count} photo of yours is kept on this device.", "A project with {count} photos of yours is kept on this device.") : t("A project with the sample photos is kept on this device."),
    asking: t("Then the project and its photos are gone for good. If you may need them again, save the project in the editor first."),
    cleared: t("Your saved work is gone from this device."),
    refused: t("This browser does not let the page keep or read anything."),
  }[state];
  return (
    <>
      <p role="status">{words}</p>
      <div className="article-actions">
        {state === "asking" ? (
          <>
            <button ref={(element) => element?.focus()} type="button" className="btn" onClick={() => setState("something")}>
              Keep it
            </button>
            {/* The second click of a double click is no answer. */}
            <button type="button" className="btn primary" onClick={(event) => event.detail < 2 && void clear()}>
              <Trash2 size={18} strokeWidth={2} aria-hidden="true" />
              Clear it for good
            </button>
          </>
        ) : (
          <button type="button" className="btn" disabled={state !== "something"} onClick={() => setState("asking")}>
            <Trash2 size={18} strokeWidth={2} aria-hidden="true" />
            Clear saved work
          </button>
        )}
      </div>
    </>
  );
}
