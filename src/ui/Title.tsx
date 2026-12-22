// The headline of a page, exposed twice like everything here. `apart` leaves the
// second exposure where it fell.
export function Title({ children, apart = false }: { children: string; apart?: boolean }) {
  return (
    <div className="title" data-apart={apart || undefined}>
      <span aria-hidden="true">{children}</span>
      <h1>{children}</h1>
    </div>
  );
}
