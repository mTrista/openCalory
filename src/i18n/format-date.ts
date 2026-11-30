/**
 * Format a date with Intl, normalizing Chinese weekdays from 星期X → 周X.
 */
export function formatLocaleDate(
  date: Date,
  dateLocale: string,
  options: Intl.DateTimeFormatOptions
): string {
  const formatted = date.toLocaleDateString(dateLocale, options);
  if (dateLocale.toLowerCase().startsWith("zh")) {
    return formatted.replaceAll("星期", "周");
  }
  return formatted;
}
