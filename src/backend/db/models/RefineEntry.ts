import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface RefineEntryAttributes {
  id: string;
  voucherNumber: string;
  date: Date;
  metalId: string;
  inputMetalId?: string | null;
  outputMetalId?: string | null;
  inputPurityId?: string | null;
  outputPurityId?: string | null;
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
  inputWeight?: number | string | null;
  refiningCharge?: number | string | null;
  reference?: string | null;
  notes?: string | null;
  status?: "DRAFT" | "POSTED" | "CANCELLED";
  cancelReason?: string | null;
  cancelledAt?: Date | null;
  createdById: string;
  createdAt?: Date;
  updatedAt?: Date;
  metal?: import("./Metal").MetalAttributes;
  counterparty?: import("./Counterparty").CounterpartyAttributes | null;
  plTransfers?: import("./RefinePLTransfer").RefinePLTransferAttributes[];
  sources?: import("./RefineSource").RefineSourceAttributes[];
}

export type RefineEntryCreationAttributes = Optional<
  RefineEntryAttributes,
  | "id"
  | "counterpartyId"
  | "inputMetalId"
  | "outputMetalId"
  | "inputPurityId"
  | "outputPurityId"
  | "contactNumber"
  | "itemCode"
  | "itemName"
  | "actualTouch"
  | "actualFine"
  | "loss"
  | "inputWeight"
  | "refiningCharge"
  | "reference"
  | "notes"
  | "status"
  | "cancelReason"
  | "cancelledAt"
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
  declare inputMetalId: string | null;
  declare outputMetalId: string | null;
  declare inputPurityId: string | null;
  declare outputPurityId: string | null;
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
  declare inputWeight: number | string | null;
  declare refiningCharge: number | string | null;
  declare reference: string | null;
  declare notes: string | null;
  declare status: "DRAFT" | "POSTED" | "CANCELLED";
  declare cancelReason: string | null;
  declare cancelledAt: Date | null;
  declare createdById: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
  declare metal?: import("./Metal").MetalAttributes;
  declare counterparty?: import("./Counterparty").CounterpartyAttributes | null;
  declare plTransfers?: import("./RefinePLTransfer").RefinePLTransferAttributes[];
  declare sources?: import("./RefineSource").RefineSourceAttributes[];
}

RefineEntry.init(
  {
    id: { type: DataTypes.STRING(191), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    voucherNumber: { type: DataTypes.STRING(100), allowNull: false, unique: true },
    date: { type: DataTypes.DATE, allowNull: false },
    metalId: { type: DataTypes.STRING(191), allowNull: false },
    inputMetalId: { type: DataTypes.STRING(191), allowNull: true },
    outputMetalId: { type: DataTypes.STRING(191), allowNull: true },
    inputPurityId: { type: DataTypes.STRING(191), allowNull: true },
    outputPurityId: { type: DataTypes.STRING(191), allowNull: true },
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
    inputWeight: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
    refiningCharge: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    reference: { type: DataTypes.STRING(191), allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true },
    status: {
      type: DataTypes.ENUM("DRAFT", "POSTED", "CANCELLED"),
      allowNull: false,
      defaultValue: "DRAFT",
    },
    cancelReason: { type: DataTypes.TEXT, allowNull: true },
    cancelledAt: { type: DataTypes.DATE, allowNull: true },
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
      { fields: ["status"] },
    ],
  }
);
