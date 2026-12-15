import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface SaleItemAttributes {
  id: string;
  saleId: string;
  lineNumber: number;
  itemCode?: string | null;
  itemName?: string | null;
  denominationId?: string | null;
  metalId: string;
  purityId: string;
  weightGrams: number | string;
  ratePerGram: number | string;
  totalAmount: number | string;
  makingCharge?: number | string | null;
  wastage?: number | string | null;
  bookingRatePerGram?: number | string | null;
  origin?: string | null;
  discountAmount?: number | string | null;
  otherCharges?: number | string | null;
  gstPct?: number | string | null;
  gstAmount?: number | string | null;
  quantity?: number | string | null;
  unit?: string | null;
  calculatedWeight?: number | string | null;
  tdsAmount?: number | string | null;
  createdAt?: Date;
  updatedAt?: Date;
  metal?: import("./Metal").MetalAttributes;
  purity?: import("./Purity").PurityAttributes;
}

export type SaleItemCreationAttributes = Optional<
  SaleItemAttributes,
  | "id"
  | "itemCode"
  | "itemName"
  | "denominationId"
  | "makingCharge"
  | "wastage"
  | "bookingRatePerGram"
  | "origin"
  | "discountAmount"
  | "otherCharges"
  | "gstPct"
  | "gstAmount"
  | "quantity"
  | "unit"
  | "calculatedWeight"
  | "tdsAmount"
  | "createdAt"
  | "updatedAt"
>;

export class SaleItem
  extends Model<SaleItemAttributes, SaleItemCreationAttributes>
  implements SaleItemAttributes
{
  declare id: string;
  declare saleId: string;
  declare lineNumber: number;
  declare itemCode: string | null;
  declare itemName: string | null;
  declare denominationId: string | null;
  declare metalId: string;
  declare purityId: string;
  declare weightGrams: number | string;
  declare ratePerGram: number | string;
  declare totalAmount: number | string;
  declare makingCharge: number | string | null;
  declare wastage: number | string | null;
  declare bookingRatePerGram: number | string | null;
  declare origin: string | null;
  declare discountAmount: number | string | null;
  declare otherCharges: number | string | null;
  declare gstPct: number | string | null;
  declare gstAmount: number | string | null;
  declare quantity: number | string | null;
  declare unit: string | null;
  declare calculatedWeight: number | string | null;
  declare tdsAmount: number | string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

SaleItem.init(
  {
    id: {
      type: DataTypes.STRING(191),
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    saleId: {
      type: DataTypes.STRING(191),
      allowNull: false,
    },
    lineNumber: {
      type: DataTypes.INTEGER,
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
    makingCharge: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: true,
    },
    wastage: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: true,
    },
    bookingRatePerGram: {
      type: DataTypes.DECIMAL(12, 4),
      allowNull: true,
    },
    origin: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    discountAmount: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: true,
    },
    otherCharges: {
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
    quantity: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
    unit: { type: DataTypes.STRING(40), allowNull: true },
    calculatedWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
    tdsAmount: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
  },
  {
    sequelize,
    tableName: "sale_item",
    timestamps: true,
    indexes: [
      { fields: ["saleId", "lineNumber"], unique: true },
      { fields: ["metalId", "purityId"] },
    ],
  }
);
