// A strip of film. The holes are cut out, so whatever lies behind shows through.
import type { CSSProperties, ReactNode, Ref } from "react";
import "./film.css";

export function Film({ children, className = "", style, ref }: { children: ReactNode; className?: string; style?: CSSProperties; ref?: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className={`film ${className}`} style={style}>
      {children}
    </div>
  );
}
