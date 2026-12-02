import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";
export type BankLedgerDirection = "CREDIT" | "DEBIT";
export type BankLedgerEntryType = "POSTING" | "REVERSAL";
export interface BankLedgerAttributes { id: string; bankAccountId: string; paymentId: string; entryType: BankLedgerEntryType; direction: BankLedgerDirection; amount: string | number; entryDate: Date; createdAt?: Date; }
export type BankLedgerCreationAttributes = Optional<BankLedgerAttributes, "id" | "createdAt">;
export class BankLedger extends Model<BankLedgerAttributes, BankLedgerCreationAttributes> implements BankLedgerAttributes { declare id: string; declare bankAccountId: string; declare paymentId: string; declare entryType: BankLedgerEntryType; declare direction: BankLedgerDirection; declare amount: string | number; declare entryDate: Date; declare readonly createdAt: Date; }
BankLedger.init({
  id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  bankAccountId: { type: DataTypes.STRING(191), allowNull: false, field: "bank_account_id" }, paymentId: { type: DataTypes.STRING(191), allowNull: false, field: "payment_id" },
  entryType: { type: DataTypes.ENUM("POSTING", "REVERSAL"), allowNull: false, field: "entry_type" }, direction: { type: DataTypes.ENUM("CREDIT", "DEBIT"), allowNull: false },
  amount: { type: DataTypes.DECIMAL(16, 2), allowNull: false }, entryDate: { type: DataTypes.DATE, allowNull: false, field: "entry_date" },
}, { sequelize, tableName: "bank_ledger", timestamps: true, updatedAt: false, underscored: true, indexes: [{ fields: ["bank_account_id", "entry_date"] }, { fields: ["payment_id", "entry_type"], unique: true }] });
