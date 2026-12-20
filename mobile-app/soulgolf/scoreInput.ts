/** Keep score fields as text while editing; convert only when the member saves. */
export function sanitizeScoreDraft(value: string, maxDigits = 2): string {
  return value.replace(/[^0-9]/g, '').slice(0, maxDigits);
}

export function parsePuttFeet(value:string):number[]|null{
 if(!value.trim())return[];
 const parts=value.split(',').map(part=>part.trim());
 if(parts.length>10||parts.some(part=>!part||!/^\d+(?:\.\d{1,2})?$/.test(part)))return null;
 const values=parts.map(Number);
 return values.every(number=>number>=0&&number<=300)?values:null;
}

export function golfScoreLabel(strokes:number,par:number|null){
 if(strokes===1)return 'Ace';
 if(par===null)return '';
 const relative=strokes-par;
 const names:Record<number,string>={[-3]:'Albatross',[-2]:'Eagle',[-1]:'Birdie',0:'Par',1:'Bogey',2:'Double',3:'Triple'};
 return names[relative]??(relative>0?`+${relative}`:`${relative}`);
}

export type ParsedScore = Readonly<{ ok: true; value: number | null }> | Readonly<{ ok: false }>;

export function parseScoreDraft(value: string, minimum: number, maximum: number, required: boolean): ParsedScore {
  if (value === '') return required ? { ok: false } : { ok: true, value: null };
  if (!/^\d{1,2}$/.test(value)) return { ok: false };
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum
    ? { ok: true, value: parsed }
    : { ok: false };
}

export function parseHoleScoreDraft(input: Readonly<{ strokes: string; putts: string; penalties: string; bunkerShots?: string }>):
  Readonly<{ ok: true; strokes: number; putts: number | null; penalties: number; bunkerShots: number }> | Readonly<{ ok: false; field: 'strokes' | 'putts' | 'penalties' | 'bunkerShots' }> {
  const strokes = parseScoreDraft(input.strokes, 1, 30, true);
  if (!strokes.ok || strokes.value === null) return { ok: false, field: 'strokes' };
  const putts = parseScoreDraft(input.putts, 0, 10, false);
  if (!putts.ok || (putts.value !== null && putts.value > strokes.value)) return { ok: false, field: 'putts' };
  const penalties = input.penalties === '' ? { ok: true as const, value: 0 } : parseScoreDraft(input.penalties, 0, 10, false);
  if (!penalties.ok || penalties.value === null) return { ok: false, field: 'penalties' };
  const bunkerShots = input.bunkerShots === undefined || input.bunkerShots === '' ? { ok: true as const, value: 0 } : parseScoreDraft(input.bunkerShots, 0, 10, false);
  if (!bunkerShots.ok || bunkerShots.value === null) return { ok: false, field: 'bunkerShots' };
  return { ok: true, strokes: strokes.value, putts: putts.value, penalties: penalties.value, bunkerShots: bunkerShots.value };
}
