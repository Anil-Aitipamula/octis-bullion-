import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export type PartyKind = "INDIVIDUAL" | "ORGANISATION";

export interface CounterpartyAttributes {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  type: "SUPPLIER" | "CUSTOMER" | "BOTH";
  isActive: boolean;
  notes?: string | null;
  partyKind: PartyKind;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  alias?: string | null;
  serialNumber?: string | null;
  contact2?: string | null;
  reference?: string | null;
  state?: string | null;
  district?: string | null;
  taluka?: string | null;
  village?: string | null;
  pinCode?: string | null;
  pan?: string | null;
  aadhaar?: string | null;
  gstin?: string | null;
  occupation?: string | null;
  dateOfBirth?: string | null;
  anniversaryDate?: string | null;
  referenceBy?: string | null;
  communication?: string | null;
  creditLimit?: string | null;
  openingBalanceDate?: string | null;
  openingDebit?: string | null;
  openingCredit?: string | null;
  bankName?: string | null;
  ifsc?: string | null;
  accountNumber?: string | null;
  branch?: string | null;
  isVip: boolean;
  event?: string | null;
  udhariType?: string | null;
  averageRate?: string | null;
  city?: string | null;
  whatsapp?: string | null;
  partyTypes?: string[] | null;
  vendorCode?: string | null;
  vendorType?: string | null;
  tags?: string[] | null;
  storeCreditBalance?: number | string | null;
  vendorCreditBalance?: number | string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export type CounterpartyCreationAttributes = Optional<
  CounterpartyAttributes,
  | "id"
  | "phone"
  | "email"
  | "address"
  | "isActive"
  | "notes"
  | "partyKind"
  | "firstName"
  | "middleName"
  | "lastName"
  | "fullName"
  | "alias"
  | "serialNumber"
  | "contact2"
  | "reference"
  | "state"
  | "district"
  | "taluka"
  | "village"
  | "pinCode"
  | "pan"
  | "aadhaar"
  | "gstin"
  | "occupation"
  | "dateOfBirth"
  | "anniversaryDate"
  | "referenceBy"
  | "communication"
  | "creditLimit"
  | "openingBalanceDate"
  | "openingDebit"
  | "openingCredit"
  | "bankName"
  | "ifsc"
  | "accountNumber"
  | "branch"
  | "isVip"
  | "event"
  | "udhariType"
  | "averageRate"
  | "city"
  | "whatsapp"
  | "partyTypes"
  | "vendorCode"
  | "vendorType"
  | "tags"
  | "storeCreditBalance"
  | "vendorCreditBalance"
  | "createdAt"
  | "updatedAt"
>;

export class Counterparty extends Model<CounterpartyAttributes, CounterpartyCreationAttributes> implements CounterpartyAttributes {
  declare id: string;
  declare name: string;
  declare phone: string | null;
  declare email: string | null;
  declare address: string | null;
  declare type: "SUPPLIER" | "CUSTOMER" | "BOTH";
  declare isActive: boolean;
  declare notes: string | null;
  declare partyKind: PartyKind;
  declare firstName: string | null;
  declare middleName: string | null;
  declare lastName: string | null;
  declare fullName: string | null;
  declare alias: string | null;
  declare serialNumber: string | null;
  declare contact2: string | null;
  declare reference: string | null;
  declare state: string | null;
  declare district: string | null;
  declare taluka: string | null;
  declare village: string | null;
  declare pinCode: string | null;
  declare pan: string | null;
  declare aadhaar: string | null;
  declare gstin: string | null;
  declare occupation: string | null;
  declare dateOfBirth: string | null;
  declare anniversaryDate: string | null;
  declare referenceBy: string | null;
  declare communication: string | null;
  declare creditLimit: string | null;
  declare openingBalanceDate: string | null;
  declare openingDebit: string | null;
  declare openingCredit: string | null;
  declare bankName: string | null;
  declare ifsc: string | null;
  declare accountNumber: string | null;
  declare branch: string | null;
  declare isVip: boolean;
  declare event: string | null;
  declare udhariType: string | null;
  declare averageRate: string | null;
  declare city: string | null;
  declare whatsapp: string | null;
  declare partyTypes: string[] | null;
  declare vendorCode: string | null;
  declare vendorType: string | null;
  declare tags: string[] | null;
  declare storeCreditBalance: number | string;
  declare vendorCreditBalance: number | string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

Counterparty.init(
  {
    id: {
      type: DataTypes.STRING(191),
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    name: {
      type: DataTypes.STRING(191),
      allowNull: false,
    },
    phone: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    email: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
    address: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    type: {
      type: DataTypes.ENUM("SUPPLIER", "CUSTOMER", "BOTH"),
      allowNull: false,
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    partyKind: {
      type: DataTypes.ENUM("INDIVIDUAL", "ORGANISATION"),
      allowNull: false,
      defaultValue: "INDIVIDUAL",
    },
    firstName: { type: DataTypes.STRING(100), allowNull: true },
    middleName: { type: DataTypes.STRING(100), allowNull: true },
    lastName: { type: DataTypes.STRING(100), allowNull: true },
    fullName: { type: DataTypes.STRING(191), allowNull: true },
    alias: { type: DataTypes.STRING(191), allowNull: true },
    serialNumber: { type: DataTypes.STRING(50), allowNull: true, unique: true },
    contact2: { type: DataTypes.STRING(50), allowNull: true },
    reference: { type: DataTypes.STRING(191), allowNull: true },
    state: { type: DataTypes.STRING(100), allowNull: true },
    district: { type: DataTypes.STRING(100), allowNull: true },
    taluka: { type: DataTypes.STRING(100), allowNull: true },
    village: { type: DataTypes.STRING(100), allowNull: true },
    pinCode: { type: DataTypes.STRING(6), allowNull: true },
    pan: { type: DataTypes.STRING(10), allowNull: true },
    aadhaar: { type: DataTypes.STRING(12), allowNull: true },
    gstin: { type: DataTypes.STRING(15), allowNull: true },
    occupation: { type: DataTypes.STRING(100), allowNull: true },
    dateOfBirth: { type: DataTypes.DATEONLY, allowNull: true },
    anniversaryDate: { type: DataTypes.DATEONLY, allowNull: true },
    referenceBy: { type: DataTypes.STRING(191), allowNull: true },
    communication: { type: DataTypes.TEXT, allowNull: true },
    creditLimit: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    openingBalanceDate: { type: DataTypes.DATEONLY, allowNull: true },
    openingDebit: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    openingCredit: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
    bankName: { type: DataTypes.STRING(191), allowNull: true },
    ifsc: { type: DataTypes.STRING(11), allowNull: true },
    accountNumber: { type: DataTypes.STRING(30), allowNull: true },
    branch: { type: DataTypes.STRING(191), allowNull: true },
    isVip: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    event: { type: DataTypes.STRING(191), allowNull: true },
    udhariType: { type: DataTypes.STRING(100), allowNull: true },
    averageRate: { type: DataTypes.DECIMAL(12, 4), allowNull: true },
    city: { type: DataTypes.STRING(100), allowNull: true },
    whatsapp: { type: DataTypes.STRING(50), allowNull: true },
    partyTypes: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: [],
    },
    vendorCode: { type: DataTypes.STRING(20), allowNull: true },
    vendorType: { type: DataTypes.STRING(30), allowNull: true },
    tags: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: [],
    },
    storeCreditBalance: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: false,
      defaultValue: 0,
    },
    vendorCreditBalance: {
      type: DataTypes.DECIMAL(16, 2),
      allowNull: false,
      defaultValue: 0,
    },
  },
  {
    sequelize,
    tableName: "counterparty",
    timestamps: true,
    indexes: [
      { fields: ["type"] },
      { fields: ["isActive"] },
      { fields: ["partyKind"] },
      { fields: ["serialNumber"], unique: true },
      { fields: ["vendorCode"] },
    ],
  }
);
