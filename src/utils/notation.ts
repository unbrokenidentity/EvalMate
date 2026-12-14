const FIGURINE_MAP: Record<string, string> = {
  K: '♔\uFE0E',
  Q: '♕\uFE0E',
  R: '♖\uFE0E',
  B: '♗\uFE0E',
  N: '♘\uFE0E',
};

export function formatSan(san: string, figurine = false): string {
  if (!figurine || !san) return san;
  return san.replace(
    /^([KQRBN])|(=)([QRBN])/g,
    (match, lead?: string, eq?: string, promo?: string) => {
      if (lead) return FIGURINE_MAP[lead] ?? lead;
      if (eq && promo) return `=${FIGURINE_MAP[promo] ?? promo}`;
      return match;
    }
  );
}