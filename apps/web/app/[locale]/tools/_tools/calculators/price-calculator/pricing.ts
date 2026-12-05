export type DiscountKind = "percent" | "amount";

export interface Discount {
  kind: DiscountKind;
  value: number;
}

/** Applies discounts one after another, as stores stack them, never going below zero. */
export function applyDiscounts(price: number, discounts: readonly Discount[]) {
  let finalPrice = price;
  for (const discount of discounts) {
    if (!Number.isFinite(discount.value)) continue;
    const reduction =
      discount.kind === "percent" ? (finalPrice * discount.value) / 100 : discount.value;
    finalPrice = Math.max(0, finalPrice - reduction);
  }
  const savings = price - finalPrice;
  return {
    finalPrice,
    savings,
    effectivePercent: price === 0 ? 0 : (savings / price) * 100,
  };
}

export type TaxDirection = "add" | "remove";

/** Splits an amount into net, tax, and gross, treating it as net (`add`) or gross (`remove`). */
export function calculateTax(amount: number, ratePercent: number, direction: TaxDirection) {
  const factor = 1 + ratePercent / 100;
  const net = direction === "add" ? amount : amount / factor;
  const gross = direction === "add" ? amount * factor : amount;
  return { net, tax: gross - net, gross };
}

/** Units a product's quantity can be given in, with their size in grams, milliliters, or pieces. */
export const quantityUnits = {
  g: { dimension: "mass", size: 1 },
  kg: { dimension: "mass", size: 1000 },
  oz: { dimension: "mass", size: 28.349_523_125 },
  lb: { dimension: "mass", size: 453.592_37 },
  ml: { dimension: "volume", size: 1 },
  l: { dimension: "volume", size: 1000 },
  "fl oz": { dimension: "volume", size: 29.573_529_562_5 },
  pcs: { dimension: "count", size: 1 },
} as const;

export type QuantityUnit = keyof typeof quantityUnits;

/** The quantities prices are compared per. */
export const comparisonUnits = {
  "100 g": { dimension: "mass", size: 100 },
  kg: { dimension: "mass", size: 1000 },
  oz: { dimension: "mass", size: 28.349_523_125 },
  lb: { dimension: "mass", size: 453.592_37 },
  "100 ml": { dimension: "volume", size: 100 },
  l: { dimension: "volume", size: 1000 },
  "fl oz": { dimension: "volume", size: 29.573_529_562_5 },
  pcs: { dimension: "count", size: 1 },
} as const;

export type ComparisonUnit = keyof typeof comparisonUnits;

export interface UnitPriceProduct {
  price: number;
  quantity: number;
  unit: QuantityUnit;
}

/**
 * Prices each product per comparison unit. Products measured in another dimension, or with
 * missing values, get `NaN`. The cheapest index is `-1` when nothing is comparable.
 */
export function compareUnitPrices(
  products: readonly UnitPriceProduct[],
  comparisonUnit: ComparisonUnit,
) {
  const target = comparisonUnits[comparisonUnit];
  const unitPrices = products.map(function priceProduct(product) {
    const unit = quantityUnits[product.unit];
    if (unit.dimension !== target.dimension || !(product.quantity > 0)) return Number.NaN;
    if (!Number.isFinite(product.price)) return Number.NaN;
    return (product.price / (product.quantity * unit.size)) * target.size;
  });
  let cheapestIndex = -1;
  for (const [index, unitPrice] of unitPrices.entries()) {
    const cheapest = unitPrices[cheapestIndex];
    if (Number.isFinite(unitPrice) && (cheapest === undefined || unitPrice < cheapest)) {
      cheapestIndex = index;
    }
  }
  return { unitPrices, cheapestIndex };
}
