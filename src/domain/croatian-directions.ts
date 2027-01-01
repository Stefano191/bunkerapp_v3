/**
 * The routing service has no Croatian, so the instructions are written here from
 * the type of each maneuver.
 */
const TURNS: Record<number, string> = {
  9: 'Blago skrenite desno',
  10: 'Skrenite desno',
  11: 'Oštro skrenite desno',
  12: 'Polukružno se okrenite udesno',
  13: 'Polukružno se okrenite ulijevo',
  14: 'Oštro skrenite lijevo',
  15: 'Skrenite lijevo',
  16: 'Blago skrenite lijevo',
  17: 'Nastavite ravno na priključnu cestu',
  18: 'Skrenite desno na priključnu cestu',
  19: 'Skrenite lijevo na priključnu cestu',
  20: 'Izađite desno',
  21: 'Izađite lijevo',
  22: 'Nastavite ravno',
  23: 'Držite se desno',
  24: 'Držite se lijevo',
  25: 'Uključite se u promet',
  28: 'Ukrcajte se na trajekt',
  29: 'Iskrcajte se s trajekta',
  37: 'Uključite se desno',
  38: 'Uključite se lijevo',
};

export function croatianInstruction(
  type: number,
  street?: string,
  roundaboutExit?: number,
): string {
  const onto = street ? ` na ${street}` : '';
  if (type >= 1 && type <= 3) return `Krenite${onto}.`;
  if (type === 4) return 'Stigli ste na odredište.';
  if (type === 5) return 'Odredište je s vaše desne strane.';
  if (type === 6) return 'Odredište je s vaše lijeve strane.';
  if (type === 26) {
    return roundaboutExit
      ? `Na kružnom toku izađite na ${roundaboutExit}. izlazu${onto}.`
      : `Uđite u kružni tok.`;
  }
  if (type === 27) return `Izađite iz kružnog toka${onto}.`;
  return `${TURNS[type] ?? 'Nastavite'}${onto}.`;
}
