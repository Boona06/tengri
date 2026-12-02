/** Original mark: crescent, mountain, water and a spear pointing upward. */
export default function TengerMark({ className = "" }: { className?: string }) {
  return <svg className={`tenger-mark ${className}`} viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <path d="M32 5 39 22 32 18 25 22Z" fill="currentColor" />
    <path d="M32 18v28M10 43l12-16 10 12 8-10 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M49 11a8 8 0 1 0 7 12 9 9 0 0 1-7-12Z" fill="currentColor" opacity=".75" />
    <path d="M10 50c7-6 14 6 22 0s15 6 22 0M16 57c5-4 11 4 16 0s11 4 16 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>;
}
