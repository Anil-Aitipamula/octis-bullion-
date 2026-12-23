import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface ExchangeItemAttributes {
  id: string;
  exchangeId: string;
  lineNumber: number;
  itemCode?: string | null;
  itemName?: string | null;
  itemCount?: number | null;
  metalId?: string | null;
  purityId?: string | null;
  grossWeight: number | string;
  touch?: number | string | null;
  point?: number | string | null;
  actualTouch?: number | string | null;
  fineWeight?: number | string | null;
  applicableRate?: number | string | null;
  metalValue?: number | string | null;
  makingCharges?: number | string | null;
  wastage?: number | string | null;
  additionalCharges?: number | string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export type ExchangeItemCreationAttributes = Optional<
  ExchangeItemAttributes,
  | "id"
  | "itemCode"
  | "itemName"
  | "itemCount"
  | "metalId"
  | "purityId"
  | "touch"
  | "point"
  | "actualTouch"
  | "fineWeight"
  | "applicableRate"
  | "metalValue"
  | "makingCharges"
  | "wastage"
  | "additionalCharges"
  | "createdAt"
  | "updatedAt"
>;

export class ExchangeItem
  extends Model<ExchangeItemAttributes, ExchangeItemCreationAttributes>
  implements ExchangeItemAttributes
{
  declare id: string;
  declare exchangeId: string;
  declare lineNumber: number;
  declare itemCode: string | null;
  declare itemName: string | null;
  declare itemCount: number | null;
  declare metalId: string | null;
  declare purityId: string | null;
  declare grossWeight: number | string;
  declare touch: number | string | null;
  declare point: number | string | null;
  declare actualTouch: number | string | null;
  declare fineWeight: number | string | null;
  declare applicableRate: number | string | null;
  declare metalValue: number | string | null;
  declare makingCharges: number | string | null;
  declare wastage: number | string | null;
  declare additionalCharges: number | string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

ExchangeItem.init(
  {
    id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    exchangeId: { type: DataTypes.STRING(191), allowNull: false },
    lineNumber: { type: DataTypes.INTEGER, allowNull: false },
    itemCode: { type: DataTypes.STRING(100), allowNull: true },
    itemName: { type: DataTypes.STRING(191), allowNull: true },
    itemCount: { type: DataTypes.INTEGER, allowNull: true },
    metalId: { type: DataTypes.STRING(191), allowNull: true },
    purityId: { type: DataTypes.STRING(191), allowNull: true },
    grossWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: false },
    touch: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    point: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    actualTouch: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    fineWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
    applicableRate: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    metalValue: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    makingCharges: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    wastage: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    additionalCharges: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
  },
  {
    sequelize,
    tableName: "exchange_item",
    timestamps: true,
    indexes: [
      { unique: true, fields: ["exchangeId", "lineNumber"] },
    ],
  }
);
