import type {BarcodeKind} from './foodDataCore';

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
