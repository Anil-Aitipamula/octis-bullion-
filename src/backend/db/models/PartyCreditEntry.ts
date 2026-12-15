import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export type PartyCreditBook = "CUSTOMER" | "VENDOR";
export type PartyCreditEntryType = "OVERPAYMENT" | "APPLIED" | "REVERSAL" | "ADJUSTMENT";

export interface PartyCreditEntryAttributes {
  id: string;
  counterpartyId: string;
  creditBook: PartyCreditBook;
  entryType: PartyCreditEntryType;
  amount: number | string;
  balanceAfter: number | string;
  saleId?: string | null;
  purchaseId?: string | null;
  exchangeId?: string | null;
  paymentId?: string | null;
  reference?: string | null;
  description?: string | null;
  createdById: string;
  createdAt?: Date;
}

export type PartyCreditEntryCreationAttributes = Optional<
  PartyCreditEntryAttributes,
  "id" | "saleId" | "purchaseId" | "exchangeId" | "paymentId" | "reference" | "description" | "createdAt"
>;

export class PartyCreditEntry
  extends Model<PartyCreditEntryAttributes, PartyCreditEntryCreationAttributes>
  implements PartyCreditEntryAttributes
{
  declare id: string;
  declare counterpartyId: string;
  declare creditBook: PartyCreditBook;
  declare entryType: PartyCreditEntryType;
  declare amount: number | string;
  declare balanceAfter: number | string;
  declare saleId: string | null;
  declare purchaseId: string | null;
  declare exchangeId: string | null;
  declare paymentId: string | null;
  declare reference: string | null;
  declare description: string | null;
  declare createdById: string;
  declare readonly createdAt: Date;
}

PartyCreditEntry.init(
  {
    id: {
      type: DataTypes.STRING(191),
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    counterpartyId: {
      type: DataTypes.STRING(191),
      allowNull: false,
    },
    creditBook: {
      type: DataTypes.ENUM("CUSTOMER", "VENDOR"),
      allowNull: false,
    },
    entryType: {
      type: DataTypes.ENUM("OVERPAYMENT", "APPLIED", "REVERSAL", "ADJUSTMENT"),
      allowNull: false,
    },
    amount: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: false,
    },
    balanceAfter: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: false,
    },
    saleId: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    purchaseId: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    exchangeId: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    paymentId: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    reference: {
      type: DataTypes.STRING(120),
      allowNull: true,
    },
    description: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    createdById: {
      type: DataTypes.STRING(191),
      allowNull: false,
    },
  },
  {
    sequelize,
    tableName: "party_credit_entry",
    timestamps: true,
    updatedAt: false,
    indexes: [
      { fields: ["counterpartyId", "creditBook"] },
      { fields: ["saleId"] },
      { fields: ["purchaseId"] },
      { fields: ["exchangeId"] },
      { fields: ["paymentId"] },
    ],
  },
);
