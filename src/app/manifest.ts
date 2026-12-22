import { appManifest } from "@/kit/manifest";
import { product } from "./product";

export const dynamic = "force-static";
export default () => appManifest(product.id, { description: product.headline, themeColor: "#1f0a0d", backgroundColor: "#1f0a0d" });
