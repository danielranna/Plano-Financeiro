import type { NextConfig } from "next";

const pdfFiles = ["./vendor/pdf-parse/**/*"];

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdf-parse"],
  outputFileTracingIncludes: {
    "*": pdfFiles,
    "/*": pdfFiles,
    "/**": pdfFiles,
    "/**/*": pdfFiles,
    "/cartao/transacoes": pdfFiles,
    "/compras/[transactionId]": pdfFiles,
    "/api/auth/pdf-reader": pdfFiles,
  },
};

export default nextConfig;
