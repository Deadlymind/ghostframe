import { pageMetadata } from "../product";
import Tool from "../../tool";

export const metadata = pageMetadata("/editor/", "Editor");
export default function Page() {
  return <Tool />;
}
