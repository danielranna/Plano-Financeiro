import Link from "next/link";
import { ProductManager } from "@/components/compras/product-manager";
import { listProducts } from "@/lib/actions/purchases";
import { Button } from "@/components/ui/button";

export default async function ProdutosPage() {
  const products = await listProducts();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Produtos</h1>
          <p className="text-muted-foreground">
            O produto é o que você compra, como ovo ou sabão em pó. Os nomes da nota ficam ligados a ele, mesmo quando o mercado escreve diferente.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/precos">Ver preços</Link>
        </Button>
      </div>
      <ProductManager
        products={products.map((product) => ({
          id: product.id,
          name: product.name,
          defaultUnit: product.default_unit,
          brands: product.brands,
          aliases: product.aliases,
        }))}
      />
    </div>
  );
}
