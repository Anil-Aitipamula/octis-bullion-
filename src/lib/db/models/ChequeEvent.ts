import { DataTypes, Model } from "sequelize";
import { sequelize } from "../sequelize";

export class ChequeEvent extends Model {
  declare id: string;
  declare paymentId: string;
  declare previousState: string | null;
  declare newState: string;
  declare actorId: string;
  declare sortKey: string;
  declare readonly createdAt: Date;
}

ChequeEvent.init({
  id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  paymentId: { type: DataTypes.STRING(191), allowNull: false, field: "payment_id" },
  previousState: { type: DataTypes.STRING(40), field: "previous_state" },
  newState: { type: DataTypes.STRING(40), allowNull: false, field: "new_state" },
  actorId: { type: DataTypes.STRING(191), allowNull: false, field: "actor_id" },
  sortKey: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0, field: "sort_key" },
}, { sequelize, tableName: "cheque_event", timestamps: true, updatedAt: false, underscored: true });
