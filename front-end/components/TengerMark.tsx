/** Original mark: a crescent moon rising between two peaks, above water. */
export default function TengerMark({ className = "" }: { className?: string }) {
  return <svg className={`tenger-mark ${className}`} viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <path d="M33 8a8 8 0 1 0 7 12 9 9 0 0 1-7-12Z" fill="currentColor" />
    <path d="M8 44l14-17 10 12 9-11 15 16" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M10 51c7-6 14 6 22 0s15 6 22 0M16 58c5-4 11 4 16 0s11 4 16 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>;
}
