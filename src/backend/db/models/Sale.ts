import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface SaleAttributes {
  id: string;
  invoiceNumber: string;
  date: Date;
  counterpartyId?: string | null;
  buyerName: string;
  buyerContact?: string | null;
  bookedForCounterpartyId?: string | null;
  bookedForName?: string | null;
  metalId: string;
  purityId: string;
  weightGrams: number | string;
  ratePerGram: number | string;
  totalAmount: number | string;
  paymentMode: "CASH" | "UPI" | "BANK_TRANSFER" | "CARD" | "CHEQUE" | "OTHER";
  pendingInvoice: boolean;
  /** Customer paid (cash/bank settled) — independent of delivery */
  paymentDone: boolean;
  /** Metal delivered / stock out posted — independent of payment */
  deliveryDone: boolean;
  makingCharge?: number | string | null;
  creditUsed?: number | string | null;
  excessCredit?: number | string | null;
  writeOffAmount?: number | string | null;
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
  items?: import("./SaleItem").SaleItemAttributes[];
}

export type SaleCreationAttributes = Optional<
  SaleAttributes,
  | "id"
  | "counterpartyId"
  | "buyerContact"
  | "bookedForCounterpartyId"
  | "bookedForName"
  | "paymentMode"
  | "pendingInvoice"
  | "paymentDone"
  | "deliveryDone"
  | "makingCharge"
  | "creditUsed"
  | "excessCredit"
  | "writeOffAmount"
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

export class Sale extends Model<SaleAttributes, SaleCreationAttributes> implements SaleAttributes {
  declare id: string;
  declare invoiceNumber: string;
  declare date: Date;
  declare counterpartyId: string | null;
  declare buyerName: string;
  declare buyerContact: string | null;
  declare bookedForCounterpartyId: string | null;
  declare bookedForName: string | null;
  declare metalId: string;
  declare purityId: string;
  declare weightGrams: number | string;
  declare ratePerGram: number | string;
  declare totalAmount: number | string;
  declare paymentMode: "CASH" | "UPI" | "BANK_TRANSFER" | "CARD" | "CHEQUE" | "OTHER";
  declare pendingInvoice: boolean;
  declare paymentDone: boolean;
  declare deliveryDone: boolean;
  declare makingCharge: number | string | null;
  declare creditUsed: number | string;
  declare excessCredit: number | string;
  declare writeOffAmount: number | string;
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

Sale.init(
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
    buyerName: {
      type: DataTypes.STRING(191),
      allowNull: false,
    },
    buyerContact: {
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
    makingCharge: {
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
    tableName: "sale",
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
