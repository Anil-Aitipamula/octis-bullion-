import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export type RefinePLTransferStatus = "PENDING_APPROVAL" | "CANCELLED";

export interface RefinePLTransferAttributes {
  id: string;
  refineId: string;
  transferDate: Date;
  amount: number | string;
  destinationAccount: string;
  status: RefinePLTransferStatus;
  reference?: string | null;
  notes?: string | null;
  cancelReason?: string | null;
  cancelledAt?: Date | null;
  createdById: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export type RefinePLTransferCreationAttributes = Optional<RefinePLTransferAttributes, "id" | "reference" | "notes" | "cancelReason" | "cancelledAt" | "createdAt" | "updatedAt">;

export class RefinePLTransfer extends Model<RefinePLTransferAttributes, RefinePLTransferCreationAttributes> implements RefinePLTransferAttributes {
  declare id: string;
  declare refineId: string;
  declare transferDate: Date;
  declare amount: number | string;
  declare destinationAccount: string;
  declare status: RefinePLTransferStatus;
  declare reference: string | null;
  declare notes: string | null;
  declare cancelReason: string | null;
  declare cancelledAt: Date | null;
  declare createdById: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

RefinePLTransfer.init({
  id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  refineId: { type: DataTypes.STRING(191), allowNull: false },
  transferDate: { type: DataTypes.DATE, allowNull: false },
  amount: { type: DataTypes.DECIMAL(16, 2), allowNull: false },
  destinationAccount: { type: DataTypes.STRING(191), allowNull: false },
  status: { type: DataTypes.ENUM("PENDING_APPROVAL", "CANCELLED"), allowNull: false, defaultValue: "PENDING_APPROVAL" },
  reference: { type: DataTypes.STRING(191), allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true },
  cancelReason: { type: DataTypes.TEXT, allowNull: true },
  cancelledAt: { type: DataTypes.DATE, allowNull: true },
  createdById: { type: DataTypes.STRING(191), allowNull: false },
}, { sequelize, tableName: "refine_pl_transfer", timestamps: true, indexes: [{ fields: ["refineId"] }, { fields: ["status"] }] });
