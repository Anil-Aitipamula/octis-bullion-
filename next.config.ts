import path from "node:path";
import type { NextConfig } from "next";

const emptyModule = path.resolve(__dirname, "src/shared/shims/empty.js");

const nextConfig: NextConfig = {
  serverExternalPackages: ["sequelize", "mysql2", "pg", "pg-hstore", "bcryptjs"],
  turbopack: {
    root: path.resolve(__dirname),
    resolveAlias: {
      sqlite3: emptyModule,
      tedious: emptyModule,
      oracledb: emptyModule,
    },
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      sqlite3: false,
      tedious: false,
      oracledb: false,
    };
    return config;
  },
};

export default nextConfig;
