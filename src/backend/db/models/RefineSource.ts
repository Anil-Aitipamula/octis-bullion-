import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface RefineSourceAttributes {
  id: string;
  refineId: string;
  exchangeItemId: string;
  exchangeId: string;
  metalId: string;
  purityId: string;
  grossWeight: number | string;
  outFine: number | string;
  actualFine: number | string;
  touch?: number | string | null;
  actualTouch?: number | string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export type RefineSourceCreationAttributes = Optional<
  RefineSourceAttributes,
  "id" | "touch" | "actualTouch" | "createdAt" | "updatedAt"
>;

export class RefineSource
  extends Model<RefineSourceAttributes, RefineSourceCreationAttributes>
  implements RefineSourceAttributes
{
  declare id: string;
  declare refineId: string;
  declare exchangeItemId: string;
  declare exchangeId: string;
  declare metalId: string;
  declare purityId: string;
  declare grossWeight: number | string;
  declare outFine: number | string;
  declare actualFine: number | string;
  declare touch: number | string | null;
  declare actualTouch: number | string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

RefineSource.init(
  {
    id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    refineId: { type: DataTypes.STRING(191), allowNull: false },
    exchangeItemId: { type: DataTypes.STRING(191), allowNull: false },
    exchangeId: { type: DataTypes.STRING(191), allowNull: false },
    metalId: { type: DataTypes.STRING(191), allowNull: false },
    purityId: { type: DataTypes.STRING(191), allowNull: false },
    grossWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: false },
    outFine: { type: DataTypes.DECIMAL(14, 4), allowNull: false },
    actualFine: { type: DataTypes.DECIMAL(14, 4), allowNull: false },
    touch: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    actualTouch: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
  },
  {
    sequelize,
    tableName: "refine_source",
    timestamps: true,
    indexes: [
      { fields: ["refineId"] },
      { unique: true, fields: ["exchangeItemId"] },
      { fields: ["exchangeId"] },
    ],
  },
);
