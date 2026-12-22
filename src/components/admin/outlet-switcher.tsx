import { switchOutlet } from "@/lib/outlets/actions";

/** Which kitchen this browser is looking at. Shown only to people with more than one. */
export function OutletSwitcher({ current, outlets }: { current: string; outlets: { id: string; name: string }[] }) {
  if (outlets.length < 2) return null;
  return (
    <form action={switchOutlet} className="flex flex-col gap-1.5">
      <span className="px-1 text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Outlet</span>
      <div className="flex flex-col gap-1">
        {outlets.map((o) => (
          <button
            key={o.id}
            name="outlet"
            value={o.id}
            aria-pressed={o.id === current}
            className={`h-9 rounded-lg px-3 text-left text-[13px] font-semibold ${o.id === current ? "bg-ink text-reversed" : "border border-line bg-paper hover:bg-line"}`}
          >
            {o.name}
          </button>
        ))}
      </div>
    </form>
  );
}
