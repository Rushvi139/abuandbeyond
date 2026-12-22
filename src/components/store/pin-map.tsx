/**
 * A small map with the delivery pin on it (OpenStreetMap, no key needed), so
 * the guest can see the pin is where they are, and staff see where a saved
 * place is. Purely a picture: the pin itself comes from the phone's GPS.
 */
export function PinMap({ lat, lng, height = 160, className = "" }: { lat: number; lng: number; height?: number; className?: string }) {
  const d = 0.004; // about 400 m each way
  const bbox = [lng - d, lat - d * 0.75, lng + d, lat + d * 0.75].map((n) => n.toFixed(5)).join(",");
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat.toFixed(6)},${lng.toFixed(6)}`;
  return (
    <div className={`overflow-hidden rounded-2xl border border-line ${className}`}>
      <iframe title="Delivery pin on the map" src={src} loading="lazy" className="block w-full border-0" style={{ height }} />
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}
        target="_blank"
        rel="noreferrer"
        className="block bg-surface px-3 py-1.5 text-[12px] font-semibold underline-offset-2 hover:underline"
      >
        Open in Google Maps
      </a>
    </div>
  );
}
