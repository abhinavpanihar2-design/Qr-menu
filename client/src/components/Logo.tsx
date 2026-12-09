export function Logo({ size = 28 }: { size?: number }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden><rect width="64" height="64" rx="15" fill="#e6f53c" /><path d="M16 38c-3-10 3-19 16-19s19 9 16 19z" fill="#14160a" /><rect x="16" y="42" width="32" height="6" rx="3" fill="#14160a" /></svg>
      <div className="leading-none"><div className="text-lg font-extrabold tracking-tight">QRMENU<span className="text-lime"> PRO</span></div><div className="mt-0.5 text-[10px] text-mute">Scan. Order. Enjoy.</div></div>
    </div>
  );
}
