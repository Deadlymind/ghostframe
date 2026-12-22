import { Editor } from "@/editor/Editor";
import { pageMetadata } from "../product";

export const metadata = pageMetadata("/editor/", "Editor", "Line up photos of the same place by hand or automatically, then save a comparison page, a time-lapse, a picture or a contact sheet.");

export default function Page() {
  return <Editor />;
}
