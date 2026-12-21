import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export type ExchangeMode = "EXCHANGE" | "PURCHASE" | "SELL";

export interface ExchangeEntryAttributes {
  id: string;
  voucherNumber: string;
  date: Date;
  metalId: string;
  purityId?: string | null;
  counterpartyId?: string | null;
  partyName: string;
  contactNumber?: string | null;
  ledgerAction?: string | null;
  mode: ExchangeMode;
  makingType?: string | null;
  makingAmount?: number | string | null;
  grossWeight: number | string;
  fineWeight?: number | string | null;
  /** Required exchange fine (Ex. Fine Weight) — compare to items fine for Sell/Purchase gap */
  targetFineWeight?: number | string | null;
  purchaseRate?: number | string | null;
  purchaseDiscount?: number | string | null;
  purchaseReceipt?: number | string | null;
  sellRate?: number | string | null;
  sellDiscount?: number | string | null;
  sellCharges?: number | string | null;
  sellReceipt?: number | string | null;
  /** GST percent on settlement taxable */
  gstPct?: number | string | null;
  /** GST amount (₹); computed from gstPct or staff override */
  gstAmount?: number | string | null;
  /** Settlement money mode for purchaseReceipt / sellReceipt legs. */
  paymentMode?: "CASH" | "BANK_TRANSFER" | "OTHER" | "UPI" | "RTGS_NEFT" | null;
  bankAccountId?: string | null;
  creditUsed?: number | string | null;
  excessCredit?: number | string | null;
  writeOffAmount?: number | string | null;
  pendingInvoice: boolean;
  deliveryDone?: boolean | null;
  status: "DRAFT" | "POSTED" | "CANCELLED";
  cancelReason?: string | null;
  cancelledAt?: Date | null;
  createdById: string;
  createdAt?: Date;
  updatedAt?: Date;
  metal?: import("./Metal").MetalAttributes;
  purity?: import("./Purity").PurityAttributes | null;
  counterparty?: import("./Counterparty").CounterpartyAttributes | null;
  items?: import("./ExchangeItem").ExchangeItemAttributes[];
}

export type ExchangeEntryCreationAttributes = Optional<
  ExchangeEntryAttributes,
  | "id"
  | "purityId"
  | "counterpartyId"
  | "contactNumber"
  | "ledgerAction"
  | "makingType"
  | "makingAmount"
  | "fineWeight"
  | "targetFineWeight"
  | "purchaseRate"
  | "purchaseDiscount"
  | "purchaseReceipt"
  | "sellRate"
  | "sellDiscount"
  | "sellCharges"
  | "sellReceipt"
  | "gstPct"
  | "gstAmount"
  | "paymentMode"
  | "bankAccountId"
  | "creditUsed"
  | "excessCredit"
  | "writeOffAmount"
  | "pendingInvoice"
  | "deliveryDone"
  | "cancelReason"
  | "cancelledAt"
  | "createdAt"
  | "updatedAt"
>;

export class ExchangeEntry
  extends Model<ExchangeEntryAttributes, ExchangeEntryCreationAttributes>
  implements ExchangeEntryAttributes
{
  declare id: string;
  declare voucherNumber: string;
  declare date: Date;
  declare metalId: string;
  declare purityId: string | null;
  declare counterpartyId: string | null;
  declare partyName: string;
  declare contactNumber: string | null;
  declare ledgerAction: string | null;
  declare mode: ExchangeMode;
  declare makingType: string | null;
  declare makingAmount: number | string | null;
  declare grossWeight: number | string;
  declare fineWeight: number | string | null;
  declare targetFineWeight: number | string | null;
  declare purchaseRate: number | string | null;
  declare purchaseDiscount: number | string | null;
  declare purchaseReceipt: number | string | null;
  declare sellRate: number | string | null;
  declare sellDiscount: number | string | null;
  declare sellCharges: number | string | null;
  declare sellReceipt: number | string | null;
  declare gstPct: number | string | null;
  declare gstAmount: number | string | null;
  declare paymentMode: "CASH" | "BANK_TRANSFER" | "OTHER" | "UPI" | "RTGS_NEFT" | null;
  declare bankAccountId: string | null;
  declare creditUsed: number | string;
  declare excessCredit: number | string;
  declare writeOffAmount: number | string;
  declare pendingInvoice: boolean;
  declare deliveryDone: boolean | null;
  declare status: "DRAFT" | "POSTED" | "CANCELLED";
  declare cancelReason: string | null;
  declare cancelledAt: Date | null;
  declare createdById: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
  declare metal?: import("./Metal").MetalAttributes;
  declare purity?: import("./Purity").PurityAttributes | null;
  declare counterparty?: import("./Counterparty").CounterpartyAttributes | null;
  declare items?: import("./ExchangeItem").ExchangeItemAttributes[];
}

ExchangeEntry.init(
  {
    id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    voucherNumber: { type: DataTypes.STRING(100), allowNull: false, unique: true },
    date: { type: DataTypes.DATE, allowNull: false },
    metalId: { type: DataTypes.STRING(191), allowNull: false },
    purityId: { type: DataTypes.STRING(191), allowNull: true },
    counterpartyId: { type: DataTypes.STRING(191), allowNull: true },
    partyName: { type: DataTypes.STRING(191), allowNull: false },
    contactNumber: { type: DataTypes.STRING(50), allowNull: true },
    ledgerAction: { type: DataTypes.STRING(191), allowNull: true },
    mode: { type: DataTypes.ENUM("EXCHANGE", "PURCHASE", "SELL"), allowNull: false },
    makingType: { type: DataTypes.STRING(100), allowNull: true },
    makingAmount: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    grossWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: false },
    fineWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
    targetFineWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
    purchaseRate: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    purchaseDiscount: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    purchaseReceipt: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    sellRate: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    sellDiscount: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    sellCharges: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    sellReceipt: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    gstPct: { type: DataTypes.DECIMAL(5, 2), allowNull: true },
    gstAmount: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    paymentMode: {
      type: DataTypes.STRING(32),
      allowNull: true,
      defaultValue: "CASH",
    },
    bankAccountId: { type: DataTypes.STRING(191), allowNull: true },
    creditUsed: { type: DataTypes.DECIMAL(16, 2), allowNull: false, defaultValue: 0 },
    excessCredit: { type: DataTypes.DECIMAL(16, 2), allowNull: false, defaultValue: 0 },
    writeOffAmount: { type: DataTypes.DECIMAL(16, 2), allowNull: false, defaultValue: 0 },
    pendingInvoice: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    deliveryDone: { type: DataTypes.BOOLEAN, allowNull: true },
    status: { type: DataTypes.ENUM("DRAFT", "POSTED", "CANCELLED"), allowNull: false },
    cancelReason: { type: DataTypes.TEXT, allowNull: true },
    cancelledAt: { type: DataTypes.DATE, allowNull: true },
    createdById: { type: DataTypes.STRING(191), allowNull: false },
  },
  {
    sequelize,
    tableName: "exchange_entry",
    timestamps: true,
    indexes: [
      { fields: ["metalId"] },
      { fields: ["counterpartyId"] },
      { fields: ["status"] },
      { fields: ["mode"] },
      { fields: ["date"] },
      { fields: ["bankAccountId"] },
    ],
  }
);
