/**
 * Floating "Check My Fit" button component.
 *
 * Renders a circular 48px button fixed at bottom-right of the page.
 * On click, sends openSidePanel message to background to open Chrome side panel.
 *
 * Per 03-UI-SPEC.md: position fixed bottom 16px right 16px, 48px circular,
 * #2563eb background, white icon, shadow-lg, z-index 9999, aria-label="Check My Fit".
 * Hover: scale 1.05, darker blue.
 */
import { sendMessage } from '../../lib/messaging';

/**
 * Simple SVG check icon (no external icon library dependency in content script).
 */
function CheckIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

export default function FloatingButton() {
  const handleClick = async () => {
    await sendMessage('openSidePanel', undefined);
  };

  return (
    <button
      onClick={handleClick}
      aria-label="Check My Fit"
      style={{
        position: 'fixed',
        bottom: '16px',
        right: '16px',
        width: '48px',
        height: '48px',
        borderRadius: '50%',
        backgroundColor: '#2563eb',
        color: 'white',
        border: 'none',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)',
        zIndex: 9999,
        transition: 'transform 0.15s ease, background-color 0.15s ease',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = 'scale(1.05)';
        e.currentTarget.style.backgroundColor = '#1d4ed8';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = 'scale(1)';
        e.currentTarget.style.backgroundColor = '#2563eb';
      }}
    >
      <CheckIcon />
    </button>
  );
}
