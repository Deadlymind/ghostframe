"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { clearWork, countKept, projectKey } from "@/editor/keep";
import { plural, t } from "@/i18n";
import { readKey } from "@/kit";
import { useLocale } from "@/use-locale";

/** Says what is kept on this device, and removes it. */
export function ClearWork() {
  useLocale();
  const [photos, setPhotos] = useState<number | null>(null);
  const [state, setState] = useState<"reading" | "nothing" | "something" | "cleared" | "refused">("reading");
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
    cleared: t("Your saved work is gone from this device."),
    refused: t("This browser does not let the page keep or read anything."),
  }[state];
  return (
    <>
      <p role="status">{words}</p>
      <button type="button" className="btn" disabled={state !== "something"} onClick={() => void clear()}>
        <Trash2 size={18} strokeWidth={2} aria-hidden="true" />
        Clear saved work
      </button>
    </>
  );
}
