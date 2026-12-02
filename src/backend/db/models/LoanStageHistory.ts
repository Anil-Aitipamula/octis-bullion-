import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export class LoanStageHistory extends Model {
  declare id: string;
  declare loanId: string;
  declare previousStage: string | null;
  declare newStage: string;
  declare actionDetail: string | null;
  declare actorId: string;
  declare sortKey: string;
  declare readonly createdAt: Date;
}

LoanStageHistory.init({
  id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  loanId: { type: DataTypes.STRING(191), allowNull: false },
  previousStage: { type: DataTypes.STRING(20) },
  newStage: { type: DataTypes.STRING(20), allowNull: false },
  actionDetail: { type: DataTypes.TEXT },
  actorId: { type: DataTypes.STRING(191), allowNull: false },
  sortKey: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
}, { sequelize, tableName: "loan_stage_history", timestamps: true, updatedAt: false });

export async function ensureLoanHistoryPrecision() {
  if (sequelize.getDialect() === "postgres") return;
  await sequelize.query("ALTER TABLE loan_stage_history MODIFY createdAt DATETIME(3) NOT NULL").catch(() => undefined);
}
