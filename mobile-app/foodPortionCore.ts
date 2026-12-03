import type { FoodDataNutrients, FoodDataProduct } from './foodDataCore.ts';

export type FoodPortionChoice = {
  id: string;
  label: string;
  unitLabel: string;
  /** Nutrients for one displayed unit. Missing provider values remain null. */
  nutrientsPerUnit: FoodDataNutrients;
  gramsPerUnit: number | null;
  basis: 'provider per-100-g' | 'provider-defined portion' | 'provider serving';
};

export type CalculatedFoodPortion = {
  amount: number;
  unitLabel: string;
  grams: number | null;
  nutrients: FoodDataNutrients;
  description: string;
};

const hasValues = (values: FoodDataNutrients) => Object.values(values).some(value => value !== null);

function scaled(values: FoodDataNutrients, factor: number): FoodDataNutrients {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value === null ? null : value * factor])) as FoodDataNutrients;
}

function safeCount(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 10000 ? value : null;
}

/** Build choices only from USDA-reported serving metadata or verified per-100-g data. */
export function foodPortionChoices(product: FoodDataProduct): FoodPortionChoice[] {
  const choices: FoodPortionChoice[] = [];
  if (hasValues(product.per100g)) {
    choices.push({
      id: 'grams', label: 'Grams', unitLabel: 'g', nutrientsPerUnit: scaled(product.per100g, 0.01),
      gramsPerUnit: 1, basis: 'provider per-100-g',
    });
    choices.push({
      id: 'ounces', label: 'Ounces', unitLabel: 'oz', nutrientsPerUnit: scaled(product.per100g, 28.349523125 / 100),
      gramsPerUnit: 28.349523125, basis: 'provider per-100-g',
    });
  }

  for (const portion of product.providerPortions || []) {
    if (!hasValues(product.per100g)) continue;
    if (!Number.isFinite(portion.gramsPerUnit) || portion.gramsPerUnit <= 0) continue;
    choices.push({
      id: portion.id,
      label: portion.label,
      unitLabel: portion.unitLabel,
      nutrientsPerUnit: scaled(product.per100g, portion.gramsPerUnit / 100),
      gramsPerUnit: portion.gramsPerUnit,
      basis: 'provider-defined portion',
    });
  }

  if (hasValues(product.perServing)) {
    const count = safeCount(product.servingUnitCount);
    const unit = product.servingUnitLabel?.trim();
    const unitIsGrams = Boolean(unit && /^(g|gram|grams)$/i.test(unit));
    if (unit && count && !unitIsGrams) {
      const perUnit = scaled(product.perServing, 1 / count);
      choices.push({
        id: 'provider-unit', label: unit, unitLabel: unit,
        nutrientsPerUnit: perUnit,
        gramsPerUnit: product.servingGrams ? product.servingGrams / count : null,
        basis: 'provider serving',
      });
    } else {
      choices.push({
        id: 'provider-serving', label: product.servingSize || 'USDA serving', unitLabel: 'serving',
        nutrientsPerUnit: product.perServing,
        gramsPerUnit: product.servingGrams || null,
        basis: 'provider serving',
      });
    }
  }

  // If the provider gave a named portion (for example, one cookie), prefer it.
  // Otherwise prefer its explicit serving, then the transparent gram basis.
  return choices;
}

export function defaultFoodPortionChoice(choices: readonly FoodPortionChoice[], preferredUnit: 'oz' | 'g' = 'g'): FoodPortionChoice | null {
  return choices.find(choice => choice.basis === 'provider-defined portion')
    || choices.find(choice => choice.id === 'provider-unit')
    || choices.find(choice => choice.id === 'provider-serving')
    || (preferredUnit === 'oz' ? choices.find(choice => choice.id === 'ounces') : null)
    || choices.find(choice => choice.id === 'grams')
    || choices[0]
    || null;
}

export function calculateFoodPortion(choice: FoodPortionChoice, amount: number): CalculatedFoodPortion {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 5000) throw new Error('Enter an amount greater than zero and no more than 5,000 units.');
  const roundedAmount = Number(amount.toFixed(3));
  const grams = choice.gramsPerUnit === null ? null : Number((choice.gramsPerUnit * roundedAmount).toFixed(1));
  const description = `${roundedAmount} ${choice.unitLabel}${grams === null ? '' : ` · ${grams} g`}`;
  return {
    amount: roundedAmount,
    unitLabel: choice.unitLabel,
    grams,
    nutrients: scaled(choice.nutrientsPerUnit, roundedAmount),
    description,
  };
}
