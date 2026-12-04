import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdf-parse"],
  outputFileTracingIncludes: {
    "**": ["./node_modules/pdf-parse/**/*"],
    "/cartao/transacoes": ["./node_modules/pdf-parse/**/*"],
    "/compras/[transactionId]": ["./node_modules/pdf-parse/**/*"],
  },
};

export default nextConfig;
