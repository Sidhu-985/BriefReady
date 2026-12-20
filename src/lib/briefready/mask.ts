/**
 * Hide phone numbers and email addresses before any text leaves the server.
 * Every masked character is replaced by exactly one "#", so offsets in the
 * masked text are also valid in the original. No offset map is needed.
 */
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE = /(?<![\d,.])(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){9}\d(?![\d,])/g;

export function maskContacts(text: string): { masked: string; count: number } {
  let count = 0;
  const hide = (m: string) => {
    count++;
    return "#".repeat(m.length);
  };
  const masked = text.replace(EMAIL, hide).replace(PHONE, hide);
  return { masked, count };
}
