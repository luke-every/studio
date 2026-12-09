/* eslint-disable @next/next/no-img-element */
/** The studio's mark: the star (public/studio-mark.png, the same as the Mac app's icon without its tile). */
export function Logo({ className = "" }: { className?: string }) {
  return <img src="/studio-mark.png" alt="Studio" className={`size-8 shrink-0 ${className}`} />;
}
