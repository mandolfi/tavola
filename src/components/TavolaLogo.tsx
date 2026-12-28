/** Tavola brand mark: dark-green ring, cream ring, terracotta centre.
 * Colours/proportions sampled from the reported reference image (CR37). */
export default function TavolaLogo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" focusable="false">
      <circle cx="50" cy="50" r="46" fill="#2D4335" />
      <circle cx="50" cy="50" r="23" fill="#F9F4E8" />
      <circle cx="50" cy="50" r="10" fill="#AE5C39" />
    </svg>
  );
}
