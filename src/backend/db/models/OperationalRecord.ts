import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface OperationalRecordAttributes {
  id: string;
  kind: string;
  recordNumber: string;
  date: Date;
  partyName?: string | null;
  counterpartyId?: string | null;
  status: string;
  title?: string | null;
  detail?: string | null;
  weight?: string | null;
  amount?: string | null;
  dueDate?: string | null;
  reference?: string | null;
  metalId?: string | null;
  purityId?: string | null;
  ratePerGram?: string | null;
  fulfilledWeight?: string | null;
  linkedSaleId?: string | null;
  createdById: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class OperationalRecord extends Model<OperationalRecordAttributes, Optional<OperationalRecordAttributes, "id" | "partyName" | "counterpartyId" | "status" | "title" | "detail" | "weight" | "amount" | "dueDate" | "reference" | "metalId" | "purityId" | "ratePerGram" | "fulfilledWeight" | "linkedSaleId" | "createdAt" | "updatedAt">> implements OperationalRecordAttributes {
  declare id: string;
  declare kind: string;
  declare recordNumber: string;
  declare date: Date;
  declare partyName: string | null;
  declare counterpartyId: string | null;
  declare status: string;
  declare title: string | null;
  declare detail: string | null;
  declare weight: string | null;
  declare amount: string | null;
  declare dueDate: string | null;
  declare reference: string | null;
  declare metalId: string | null;
  declare purityId: string | null;
  declare ratePerGram: string | null;
  declare fulfilledWeight: string | null;
  declare linkedSaleId: string | null;
  declare createdById: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

OperationalRecord.init({
  id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  kind: { type: DataTypes.STRING(40), allowNull: false },
  recordNumber: { type: DataTypes.STRING(100), allowNull: false, unique: true },
  date: { type: DataTypes.DATE, allowNull: false },
  partyName: { type: DataTypes.STRING(191) },
  counterpartyId: { type: DataTypes.STRING(191) },
  status: { type: DataTypes.STRING(40), allowNull: false, defaultValue: "OPEN" },
  title: { type: DataTypes.STRING(191) },
  detail: { type: DataTypes.TEXT },
  weight: { type: DataTypes.DECIMAL(14, 4) },
  amount: { type: DataTypes.DECIMAL(16, 2) },
  dueDate: { type: DataTypes.DATEONLY },
  reference: { type: DataTypes.STRING(191) },
  metalId: { type: DataTypes.STRING(191) },
  purityId: { type: DataTypes.STRING(191) },
  ratePerGram: { type: DataTypes.DECIMAL(14, 4) },
  fulfilledWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: false, defaultValue: "0.0000" },
  linkedSaleId: { type: DataTypes.STRING(191) },
  createdById: { type: DataTypes.STRING(191), allowNull: false },
}, { sequelize, tableName: "operational_record", timestamps: true, indexes: [{ fields: ["kind", "status"] }] });
