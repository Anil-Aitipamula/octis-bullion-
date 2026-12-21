import type { PartyCreditBook } from "@/shared/utils/party-credit-book";

export type TradeKind = "purchase" | "sale" | "exchange";

export type RecordedTradeSettlement = {
  cashAmount: string;
  bankAmount: string;
  bankAccountId: string;
  creditUsed: string;
  creditBook?: PartyCreditBook;
  writeOffAmount: string;
  revision: string;
};
