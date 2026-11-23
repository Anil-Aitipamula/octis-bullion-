import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface ExchangeItemAttributes {
  id: string;
  exchangeId: string;
  lineNumber: number;
  itemCode?: string | null;
  itemName?: string | null;
  grossWeight: number | string;
  touch?: number | string | null;
  point?: number | string | null;
  actualTouch?: number | string | null;
  fineWeight?: number | string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export type ExchangeItemCreationAttributes = Optional<
  ExchangeItemAttributes,
  "id" | "itemCode" | "itemName" | "touch" | "point" | "actualTouch" | "fineWeight" | "createdAt" | "updatedAt"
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
  declare grossWeight: number | string;
  declare touch: number | string | null;
  declare point: number | string | null;
  declare actualTouch: number | string | null;
  declare fineWeight: number | string | null;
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
    grossWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: false },
    touch: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    point: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    actualTouch: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    fineWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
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
