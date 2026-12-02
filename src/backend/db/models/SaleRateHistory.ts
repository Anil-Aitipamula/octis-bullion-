import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface SaleRateHistoryAttributes {
  id: string;
  saleId: string;
  lineNumber: number;
  previousRatePerGram: number | string;
  previousTotalAmount: number | string;
  newRatePerGram: number | string;
  newTotalAmount: number | string;
  provisionalRate?: number | string | null;
  fixingNotes?: string | null;
  actorId: string;
  createdAt?: Date;
}

export type SaleRateHistoryCreationAttributes = Optional<
  SaleRateHistoryAttributes,
  "id" | "provisionalRate" | "fixingNotes" | "createdAt"
>;

export class SaleRateHistory extends Model<SaleRateHistoryAttributes, SaleRateHistoryCreationAttributes> implements SaleRateHistoryAttributes {
  declare id: string;
  declare saleId: string;
  declare lineNumber: number;
  declare previousRatePerGram: number | string;
  declare previousTotalAmount: number | string;
  declare newRatePerGram: number | string;
  declare newTotalAmount: number | string;
  declare provisionalRate: number | string | null;
  declare fixingNotes: string | null;
  declare actorId: string;
  declare readonly createdAt: Date;
}

SaleRateHistory.init(
  {
    id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    saleId: { type: DataTypes.STRING(191), allowNull: false },
    lineNumber: { type: DataTypes.INTEGER, allowNull: false },
    previousRatePerGram: { type: DataTypes.DECIMAL(12, 4), allowNull: false },
    previousTotalAmount: { type: DataTypes.DECIMAL(16, 2), allowNull: false },
    newRatePerGram: { type: DataTypes.DECIMAL(12, 4), allowNull: false },
    newTotalAmount: { type: DataTypes.DECIMAL(16, 2), allowNull: false },
    provisionalRate: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    fixingNotes: { type: DataTypes.TEXT, allowNull: true },
    actorId: { type: DataTypes.STRING(191), allowNull: false },
  },
  {
    sequelize,
    tableName: "sale_rate_history",
    timestamps: true,
    updatedAt: false,
    indexes: [{ fields: ["saleId"] }],
  }
);
