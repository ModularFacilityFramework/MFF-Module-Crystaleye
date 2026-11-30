// How this module shows a date: day first, dd/MM/yyyy (user's order,
// 30/11/2026), in the viewer's own time zone, whatever the browser's language.
// The one place that formats a date for the screen: use it for every date shown,
// and replace its body with core's shared formatter once core offers one.
const two = number => String(number).padStart(2, '0');

// An ISO date and time from the server -> "05/09/2026"; "" for none or unreadable.
export function formatDate(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()}`;
}
