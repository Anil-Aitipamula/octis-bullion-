import Decimal from "decimal.js";

export interface LandedCostInput {
  usdOuncePrice: string | number;
  usdInrRate: string | number;
  customsDutyPct?: string | number;
  gstPct?: string | number;
  marginPerGram?: string | number;
}

export interface LandedCostResult {
  baseInrPerOz: string;
  dutyAmountPerOz: string;
  gstAmountPerOz: string;
  totalLandedPerOz: string;
  landedCostPerGram: string;
  recommendedSellRate: string;
  recommendedBuyRate: string;
}

/**
 * Existing landed-cost formula, kept out of the database service so the
 * rates screen can calculate it in the browser.
 * Landed per gram = (USD/oz × USD/INR × (1 + duty) × (1 + GST)) / 31.1
 */
export function calculateLandedCost(input: LandedCostInput): LandedCostResult {
  const ozPrice = new Decimal(input.usdOuncePrice || 0);
  const usdInr = new Decimal(input.usdInrRate || 0);
  const dutyPct = new Decimal(input.customsDutyPct ?? 15).dividedBy(100);
  const gstPct = new Decimal(input.gstPct ?? 3).dividedBy(100);
  const margin = new Decimal(input.marginPerGram ?? 50);

  if (ozPrice.lessThanOrEqualTo(0) || usdInr.lessThanOrEqualTo(0)) {
    return {
      baseInrPerOz: "0.00",
      dutyAmountPerOz: "0.00",
      gstAmountPerOz: "0.00",
      totalLandedPerOz: "0.00",
      landedCostPerGram: "0.00",
      recommendedSellRate: "0.00",
      recommendedBuyRate: "0.00",
    };
  }

  const baseInrPerOz = ozPrice.times(usdInr);
  const dutyAmountPerOz = baseInrPerOz.times(dutyPct);
  const landedWithDuty = baseInrPerOz.plus(dutyAmountPerOz);
  const gstAmountPerOz = landedWithDuty.times(gstPct);
  const totalLandedPerOz = landedWithDuty.plus(gstAmountPerOz);
  const landedCostPerGram = totalLandedPerOz.dividedBy(31.1).toDecimalPlaces(2);
  const recommendedSellRate = landedCostPerGram.plus(margin).toDecimalPlaces(2);
  const recommendedBuyRate = landedCostPerGram.minus(margin).toDecimalPlaces(2);

  return {
    baseInrPerOz: baseInrPerOz.toFixed(2),
    dutyAmountPerOz: dutyAmountPerOz.toFixed(2),
    gstAmountPerOz: gstAmountPerOz.toFixed(2),
    totalLandedPerOz: totalLandedPerOz.toFixed(2),
    landedCostPerGram: landedCostPerGram.toFixed(2),
    recommendedSellRate: recommendedSellRate.toFixed(2),
    recommendedBuyRate: recommendedBuyRate.toFixed(2),
  };
}
