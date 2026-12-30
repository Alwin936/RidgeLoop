export function cleanName(raw) {
  // printable characters only, single spaces, 16 at most
  const s = typeof raw === 'string' ? raw.normalize('NFKC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim() : '';
  return Array.from(s).slice(0, 16).join('').trim();
}
