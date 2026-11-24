import {normalizeBarcode, type BarcodeKind} from './foodDataCore.ts';

const CAMERA_BARCODE_KINDS: Readonly<Record<string, BarcodeKind>> = {
  ean8: 'ean_8',
  ean13: 'ean_13',
  upc_a: 'upc_a',
  upc_e: 'upc_e',
};

export function cameraBarcodeKind(type: string): BarcodeKind | undefined {
  return CAMERA_BARCODE_KINDS[type];
}

/** Atomically claims the first camera callback for the current scanner opening. */
export function claimBarcodeScan(gate: {current: boolean}): boolean {
  if (gate.current) return false;
  gate.current = true;
  return true;
}

export type BarcodeLookupGate = {current: number};
export type BarcodeLookupTicket = {sequence: number; identity: string};

/** Canonical identity used to bind a completed response to the entered GTIN. */
export function barcodeLookupIdentity(value: string, kind?: BarcodeKind | null): string | null {
  return normalizeBarcode(value, kind ?? undefined)?.gtin14 ?? null;
}

/** Start a new lookup generation. Older responses become stale immediately. */
export function beginBarcodeLookup(gate: BarcodeLookupGate, identity: string): BarcodeLookupTicket {
  gate.current += 1;
  return {sequence: gate.current, identity};
}

export function invalidateBarcodeLookup(gate: BarcodeLookupGate): void {
  gate.current += 1;
}

export function isCurrentBarcodeLookup(gate: BarcodeLookupGate, ticket: BarcodeLookupTicket, currentIdentity: string | null): boolean {
  return ticket.sequence === gate.current && ticket.identity === currentIdentity;
}

/** Applies only the newest result for the barcode that is still in the input. */
export async function runLatestBarcodeLookup<T>(
  gate: BarcodeLookupGate,
  ticket: BarcodeLookupTicket,
  currentIdentity: () => string | null,
  request: () => Promise<T>,
  onResult: (result: T) => void,
  onError: (error: unknown) => void,
  onSettled: () => void,
): Promise<void> {
  try {
    const result = await request();
    if (isCurrentBarcodeLookup(gate, ticket, currentIdentity())) onResult(result);
  } catch (error) {
    if (isCurrentBarcodeLookup(gate, ticket, currentIdentity())) onError(error);
  } finally {
    if (ticket.sequence === gate.current) onSettled();
  }
}
