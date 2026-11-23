import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface RefineEntryAttributes {
  id: string;
  voucherNumber: string;
  date: Date;
  metalId: string;
  counterpartyId?: string | null;
  partyName: string;
  contactNumber?: string | null;
  itemCode?: string | null;
  itemName?: string | null;
  outWeight: number | string;
  outFine: number | string;
  touch: number | string;
  inFine: number | string;
  actualTouch?: number | string | null;
  actualFine?: number | string | null;
  loss?: number | string | null;
  createdById: string;
  createdAt?: Date;
  updatedAt?: Date;
  metal?: import("./Metal").MetalAttributes;
  counterparty?: import("./Counterparty").CounterpartyAttributes | null;
}

export type RefineEntryCreationAttributes = Optional<
  RefineEntryAttributes,
  | "id"
  | "counterpartyId"
  | "contactNumber"
  | "itemCode"
  | "itemName"
  | "actualTouch"
  | "actualFine"
  | "loss"
  | "createdAt"
  | "updatedAt"
>;

export class RefineEntry
  extends Model<RefineEntryAttributes, RefineEntryCreationAttributes>
  implements RefineEntryAttributes
{
  declare id: string;
  declare voucherNumber: string;
  declare date: Date;
  declare metalId: string;
  declare counterpartyId: string | null;
  declare partyName: string;
  declare contactNumber: string | null;
  declare itemCode: string | null;
  declare itemName: string | null;
  declare outWeight: number | string;
  declare outFine: number | string;
  declare touch: number | string;
  declare inFine: number | string;
  declare actualTouch: number | string | null;
  declare actualFine: number | string | null;
  declare loss: number | string | null;
  declare createdById: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
  declare metal?: import("./Metal").MetalAttributes;
  declare counterparty?: import("./Counterparty").CounterpartyAttributes | null;
}

RefineEntry.init(
  {
    id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    voucherNumber: { type: DataTypes.STRING(100), allowNull: false, unique: true },
    date: { type: DataTypes.DATE, allowNull: false },
    metalId: { type: DataTypes.STRING(191), allowNull: false },
    counterpartyId: { type: DataTypes.STRING(191), allowNull: true },
    partyName: { type: DataTypes.STRING(191), allowNull: false },
    contactNumber: { type: DataTypes.STRING(50), allowNull: true },
    itemCode: { type: DataTypes.STRING(100), allowNull: true },
    itemName: { type: DataTypes.STRING(191), allowNull: true },
    outWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: false },
    outFine: { type: DataTypes.DECIMAL(14, 4), allowNull: false },
    touch: { type: DataTypes.DECIMAL(12, 4), allowNull: false },
    inFine: { type: DataTypes.DECIMAL(14, 4), allowNull: false },
    actualTouch: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    actualFine: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
    loss: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
    createdById: { type: DataTypes.STRING(191), allowNull: false },
  },
  {
    sequelize,
    tableName: "refine_entry",
    timestamps: true,
    indexes: [
      { fields: ["date"] },
      { fields: ["metalId"] },
      { fields: ["counterpartyId"] },
      { fields: ["partyName"] },
    ],
  }
);
