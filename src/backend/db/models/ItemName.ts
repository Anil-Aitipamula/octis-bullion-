import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../sequelize";

export interface ItemNameAttributes {
  id: string;
  name: string;
  normalizedName: string;
  isActive: boolean;
  createdById?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export type ItemNameCreationAttributes = Optional<
  ItemNameAttributes,
  "id" | "isActive" | "createdById" | "createdAt" | "updatedAt"
>;

export class ItemName
  extends Model<ItemNameAttributes, ItemNameCreationAttributes>
  implements ItemNameAttributes
{
  declare id: string;
  declare name: string;
  declare normalizedName: string;
  declare isActive: boolean;
  declare createdById: string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

ItemName.init(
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
    normalizedName: {
      type: DataTypes.STRING(191),
      allowNull: false,
      unique: true,
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    createdById: {
      type: DataTypes.STRING(191),
      allowNull: true,
    },
  },
  {
    sequelize,
    tableName: "item_name",
    timestamps: true,
  },
);
