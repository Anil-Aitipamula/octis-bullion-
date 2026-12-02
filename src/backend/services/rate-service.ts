import Decimal from "decimal.js";
import {
  MetalRate,
  Metal,
  Purity,
  User,
  runTransaction,
} from "@/backend/db";
import { writeAudit } from "./audit-service";
import type { Role } from "@/backend/db/types";
import { calculateLandedCost } from "@/shared/domain/landed-cost";

export { calculateLandedCost };
export type { LandedCostInput, LandedCostResult } from "@/shared/domain/landed-cost";

export interface SetRateInput {
  metalId: string;
  purityId: string;
  buyRate: string;
  sellRate: string;
  mcxBenchmarkRate?: string;
  usdOunceRate?: string;
  usdInrRate?: string;
  customsDutyPct?: string;
  gstPct?: string;
  marginPerGram?: string;
}

export async function setMetalRate(
  actorId: string,
  actorRole: Role,
  input: SetRateInput
) {
  const buy = new Decimal(input.buyRate);
  const sell = new Decimal(input.sellRate);
  if (buy.lessThanOrEqualTo(0)) throw new Error("Buy rate must be positive.");
  if (sell.lessThanOrEqualTo(0)) throw new Error("Sell rate must be positive.");
  if (sell.lessThan(buy)) throw new Error("Selling rate cannot be lower than buying rate.");

  let landedCost: string | null = null;
  if (input.usdOunceRate && input.usdInrRate) {
    const calc = calculateLandedCost({
      usdOuncePrice: input.usdOunceRate,
      usdInrRate: input.usdInrRate,
      customsDutyPct: input.customsDutyPct,
      gstPct: input.gstPct,
      marginPerGram: input.marginPerGram,
    });
    landedCost = calc.landedCostPerGram;
  }

  return runTransaction(async (t) => {
    let rate = await MetalRate.findOne({
      where: { metalId: input.metalId, purityId: input.purityId },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    const isNew = !rate;
    const prevRates = rate ? { buy: rate.buyRate, sell: rate.sellRate } : null;

    if (!rate) {
      rate = await MetalRate.create(
        {
          metalId: input.metalId,
          purityId: input.purityId,
          buyRate: buy.toString(),
          sellRate: sell.toString(),
          mcxBenchmarkRate: input.mcxBenchmarkRate || null,
          usdOunceRate: input.usdOunceRate || null,
          usdInrRate: input.usdInrRate || null,
          customsDutyPct: input.customsDutyPct || "15.00",
          gstPct: input.gstPct || "3.00",
          marginPerGram: input.marginPerGram || "50.00",
          landedCostPerGram: landedCost,
          isLive: true,
          updatedById: actorId,
        },
        { transaction: t }
      );
    } else {
      rate.buyRate = buy.toString();
      rate.sellRate = sell.toString();
      if (input.mcxBenchmarkRate !== undefined) rate.mcxBenchmarkRate = input.mcxBenchmarkRate || null;
      if (input.usdOunceRate !== undefined) rate.usdOunceRate = input.usdOunceRate || null;
      if (input.usdInrRate !== undefined) rate.usdInrRate = input.usdInrRate || null;
      if (input.customsDutyPct !== undefined) rate.customsDutyPct = input.customsDutyPct || "15.00";
      if (input.gstPct !== undefined) rate.gstPct = input.gstPct || "3.00";
      if (input.marginPerGram !== undefined) rate.marginPerGram = input.marginPerGram || "50.00";
      if (landedCost) rate.landedCostPerGram = landedCost;
      rate.updatedById = actorId;
      await rate.save({ transaction: t });
    }

    await writeAudit(t, {
      action: isNew ? "CREATE" : "UPDATE",
      entityType: "MetalRate",
      entityId: rate.id,
      actorId,
      metalId: input.metalId,
      purityId: input.purityId,
      prevState: prevRates,
      nextState: { buyRate: buy.toString(), sellRate: sell.toString() },
      description: `Rate updated: Buy ₹${buy.toFixed(2)}/g, Sell ₹${sell.toFixed(2)}/g`,
    });

    return rate.get({ plain: true });
  });
}

export async function getLiveRates() {
  const rates = await MetalRate.findAll({
    where: { isLive: true },
    include: [
      { model: Metal, as: "metal" },
      { model: Purity, as: "purity" },
      { model: User, as: "updatedBy", attributes: ["id", "name", "email"] },
    ],
    order: [["updatedAt", "DESC"]],
  });

  return rates.map((r) => r.get({ plain: true }));
}
