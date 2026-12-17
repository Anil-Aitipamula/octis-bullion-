import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export type PartyWriteOffBook =
  | "RECEIVABLE"
  | "PAYABLE"
  | "STORE_CREDIT"
  | "VENDOR_CREDIT";

export interface PartyWriteOffAttributes {
  id: string;
  writeOffNumber: string;
  counterpartyId: string;
  book: PartyWriteOffBook;
  amount: number | string;
  date: Date;
  saleId?: string | null;
  purchaseId?: string | null;
  exchangeId?: string | null;
  paymentId?: string | null;
  reason?: string | null;
  status: "POSTED" | "CANCELLED";
  cancelledAt?: Date | null;
  cancelledById?: string | null;
  cancelReason?: string | null;
  createdById: string;
  createdAt?: Date;
}

export type PartyWriteOffCreationAttributes = Optional<
  PartyWriteOffAttributes,
  | "id"
  | "saleId"
  | "purchaseId"
  | "exchangeId"
  | "paymentId"
  | "reason"
  | "status"
  | "cancelledAt"
  | "cancelledById"
  | "cancelReason"
  | "createdAt"
>;

export class PartyWriteOff
  extends Model<PartyWriteOffAttributes, PartyWriteOffCreationAttributes>
  implements PartyWriteOffAttributes
{
  declare id: string;
  declare writeOffNumber: string;
  declare counterpartyId: string;
  declare book: PartyWriteOffBook;
  declare amount: number | string;
  declare date: Date;
  declare saleId: string | null;
  declare purchaseId: string | null;
  declare exchangeId: string | null;
  declare paymentId: string | null;
  declare reason: string | null;
  declare status: "POSTED" | "CANCELLED";
  declare cancelledAt: Date | null;
  declare cancelledById: string | null;
  declare cancelReason: string | null;
  declare createdById: string;
  declare readonly createdAt: Date;
}

PartyWriteOff.init(
  {
    id: {
      type: DataTypes.STRING(191),
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    writeOffNumber: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
    },
    counterpartyId: {
      type: DataTypes.STRING(191),
      allowNull: false,
    },
    book: {
      type: DataTypes.ENUM("RECEIVABLE", "PAYABLE", "STORE_CREDIT", "VENDOR_CREDIT"),
      allowNull: false,
    },
    amount: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: false,
    },
    date: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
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
    reason: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM("POSTED", "CANCELLED"),
      allowNull: false,
      defaultValue: "POSTED",
    },
    cancelledAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    cancelledById: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    cancelReason: {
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
    tableName: "party_write_off",
    timestamps: true,
    updatedAt: false,
    indexes: [
      { fields: ["counterpartyId", "status"] },
      { fields: ["book"] },
      { fields: ["date"] },
    ],
  },
);
