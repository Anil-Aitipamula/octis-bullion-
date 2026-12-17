import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface PurchaseAttributes {
  id: string;
  invoiceNumber: string;
  date: Date;
  counterpartyId?: string | null;
  supplierName: string;
  supplierContact?: string | null;
  bookedForCounterpartyId?: string | null;
  bookedForName?: string | null;
  metalId: string;
  purityId: string;
  itemCode?: string | null;
  itemName?: string | null;
  denominationId?: string | null;
  weightGrams: number | string;
  ratePerGram: number | string;
  totalAmount: number | string;
  /** Making / minting charge (₹), added to metal value for totalAmount */
  makingCharge?: number | string | null;
  /** Wastage (₹), added with making before discount and GST */
  wastage?: number | string | null;
  /** Invoice discount (₹), subtracted before GST */
  discountAmount?: number | string | null;
  /** GST percent applied on taxable (metal + making − discount) */
  gstPct?: number | string | null;
  /** GST amount (₹); may be computed from gstPct or staff override */
  gstAmount?: number | string | null;
  creditUsed?: number | string | null;
  excessCredit?: number | string | null;
  writeOffAmount?: number | string | null;
  paymentMode: "CASH" | "UPI" | "BANK_TRANSFER" | "CARD" | "CHEQUE" | "OTHER";
  pendingInvoice: boolean;
  /** Shop tracking: money fully settled for this purchase */
  paymentDone: boolean;
  /** Shop tracking: metal delivered / received (stock in) */
  deliveryDone: boolean;
  notes?: string | null;
  status: "DRAFT" | "POSTED" | "CANCELLED";
  cancelReason?: string | null;
  cancelledAt?: Date | null;
  rateType?: "FIXED" | "UNFIXED";
  rateStatus?: "FIXED" | "UNFIXED";
  fixedAt?: Date | null;
  fixedById?: string | null;
  provisionalRate?: number | string | null;
  fixingNotes?: string | null;
  createdById: string;
  createdAt?: Date;
  updatedAt?: Date;
  metal?: import("./Metal").MetalAttributes;
  purity?: import("./Purity").PurityAttributes;
  counterparty?: import("./Counterparty").CounterpartyAttributes | null;
  bookedForCounterparty?: import("./Counterparty").CounterpartyAttributes | null;
  createdBy?: import("./User").UserAttributes;
  fixedBy?: import("./User").UserAttributes | null;
}

export type PurchaseCreationAttributes = Optional<
  PurchaseAttributes,
  | "id"
  | "counterpartyId"
  | "supplierContact"
  | "bookedForCounterpartyId"
  | "bookedForName"
  | "paymentMode"
  | "makingCharge"
  | "wastage"
  | "discountAmount"
  | "gstPct"
  | "gstAmount"
  | "creditUsed"
  | "excessCredit"
  | "writeOffAmount"
  | "itemCode"
  | "itemName"
  | "denominationId"
  | "pendingInvoice"
  | "paymentDone"
  | "deliveryDone"
  | "notes"
  | "status"
  | "cancelReason"
  | "cancelledAt"
  | "rateType"
  | "rateStatus"
  | "fixedAt"
  | "fixedById"
  | "provisionalRate"
  | "fixingNotes"
  | "createdAt"
  | "updatedAt"
>;

export class Purchase extends Model<PurchaseAttributes, PurchaseCreationAttributes> implements PurchaseAttributes {
  declare id: string;
  declare invoiceNumber: string;
  declare date: Date;
  declare counterpartyId: string | null;
  declare supplierName: string;
  declare supplierContact: string | null;
  declare bookedForCounterpartyId: string | null;
  declare bookedForName: string | null;
  declare metalId: string;
  declare purityId: string;
  declare itemCode: string | null;
  declare itemName: string | null;
  declare denominationId: string | null;
  declare weightGrams: number | string;
  declare ratePerGram: number | string;
  declare totalAmount: number | string;
  declare makingCharge: number | string | null;
  declare wastage: number | string | null;
  declare discountAmount: number | string | null;
  declare gstPct: number | string | null;
  declare gstAmount: number | string | null;
  declare creditUsed: number | string;
  declare excessCredit: number | string;
  declare writeOffAmount: number | string;
  declare paymentMode: "CASH" | "UPI" | "BANK_TRANSFER" | "CARD" | "CHEQUE" | "OTHER";
  declare pendingInvoice: boolean;
  declare paymentDone: boolean;
  declare deliveryDone: boolean;
  declare notes: string | null;
  declare status: "DRAFT" | "POSTED" | "CANCELLED";
  declare cancelReason: string | null;
  declare cancelledAt: Date | null;
  declare rateType: "FIXED" | "UNFIXED";
  declare rateStatus: "FIXED" | "UNFIXED";
  declare fixedAt: Date | null;
  declare fixedById: string | null;
  declare provisionalRate: number | string | null;
  declare fixingNotes: string | null;
  declare createdById: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

Purchase.init(
  {
    id: {
      type: DataTypes.STRING(191),
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    invoiceNumber: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
    },
    date: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    counterpartyId: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    supplierName: {
      type: DataTypes.STRING(191),
      allowNull: false,
    },
    supplierContact: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    bookedForCounterpartyId: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    bookedForName: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    metalId: {
      type: DataTypes.STRING(191),
      allowNull: false,
    },
    purityId: {
      type: DataTypes.STRING(191),
      allowNull: false,
    },
    itemCode: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    itemName: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    denominationId: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    weightGrams: {
      type: DataTypes.DECIMAL(14, 4),
      allowNull: false,
    },
    ratePerGram: {
      type: DataTypes.DECIMAL(12, 4),
      allowNull: false,
    },
    totalAmount: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: false,
    },
    makingCharge: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: true,
    },
    wastage: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: true,
    },
    discountAmount: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: true,
    },
    gstPct: {
      type: DataTypes.DECIMAL(5, 2),
      allowNull: true,
    },
    gstAmount: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: true,
    },
    creditUsed: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: false,
      defaultValue: 0,
    },
    excessCredit: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: false,
      defaultValue: 0,
    },
    writeOffAmount: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: false,
      defaultValue: 0,
    },
    paymentMode: {
      type: DataTypes.ENUM("CASH", "UPI", "BANK_TRANSFER", "CARD", "CHEQUE", "OTHER"),
      defaultValue: "CASH",
    },
    pendingInvoice: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    paymentDone: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    deliveryDone: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM("DRAFT", "POSTED", "CANCELLED"),
      defaultValue: "DRAFT",
    },
    cancelReason: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    cancelledAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    rateType: {
      type: DataTypes.ENUM("FIXED", "UNFIXED"),
      defaultValue: "FIXED",
    },
    rateStatus: {
      type: DataTypes.ENUM("FIXED", "UNFIXED"),
      defaultValue: "FIXED",
    },
    fixedAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    fixedById: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    provisionalRate: {
      type: DataTypes.DECIMAL(12, 4),
      allowNull: true,
    },
    fixingNotes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    createdById: {
      type: DataTypes.STRING(191),
      allowNull: false,
    },
  },
  {
    sequelize,
    tableName: "purchase",
    timestamps: true,
    indexes: [
      { fields: ["date"] },
      { fields: ["metalId", "purityId"] },
      { fields: ["status"] },
      { fields: ["pendingInvoice"] },
      { fields: ["rateStatus"] },
      { fields: ["counterpartyId"] },
      { fields: ["bookedForCounterpartyId"] },
    ],
  }
);
