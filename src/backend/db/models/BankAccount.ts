import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface BankAccountAttributes {
  id: string; accountName: string; bankName: string; accountReference: string;
  openingBalance: string | number; isActive: boolean; createdAt?: Date; updatedAt?: Date;
}
export type BankAccountCreationAttributes = Optional<BankAccountAttributes, "id" | "openingBalance" | "isActive" | "createdAt" | "updatedAt">;
export class BankAccount extends Model<BankAccountAttributes, BankAccountCreationAttributes> implements BankAccountAttributes {
  declare id: string; declare accountName: string; declare bankName: string; declare accountReference: string;
  declare openingBalance: string | number; declare isActive: boolean; declare readonly createdAt: Date; declare readonly updatedAt: Date;
}
BankAccount.init({
  id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  accountName: { type: DataTypes.STRING(191), allowNull: false, field: "account_name" },
  bankName: { type: DataTypes.STRING(191), allowNull: false, field: "bank_name" },
  accountReference: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: "account_reference" },
  openingBalance: { type: DataTypes.DECIMAL(16, 2), allowNull: false, defaultValue: "0.00", field: "opening_balance" },
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, field: "is_active" },
}, { sequelize, tableName: "bank_account", timestamps: true, underscored: true, indexes: [{ fields: ["is_active"] }, { fields: ["account_reference"], unique: true }] });
