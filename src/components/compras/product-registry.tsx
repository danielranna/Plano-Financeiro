"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveCatalogProduct } from "@/lib/actions/purchases";
import { ITEM_UNITS } from "@/lib/purchases/catalog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ProductRegistry({
  products,
}: {
  products: Array<{ id: string; name: string; defaultUnit: string; brands: string[] }>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [unit, setUnit] = useState<string>("un");
  const [brands, setBrands] = useState("");

  function handleSave() {
    startTransition(async () => {
      try {
        await saveCatalogProduct({ name, unit, brands });
        setName("");
        setBrands("");
        toast.success("Produto registrado");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao registrar");
      }
    });
  }

  return (
    <div className="space-y-4 rounded-xl border bg-card p-5">
      <div>
        <h2 className="text-lg font-semibold">Produtos</h2>
        <p className="text-sm text-muted-foreground">
          O produto é um só. As marcas ficam nele: maionese pode ser Hellmann&apos;s e Heinz. Sem marca, como pão francês, deixe o campo vazio.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-[1fr_120px_1fr_auto] md:items-end">
        <div className="space-y-2">
          <Label htmlFor="product-name">Produto</Label>
          <Input
            id="product-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Maionese"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="product-unit">Unidade</Label>
          <select
            id="product-unit"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={unit}
            onChange={(event) => setUnit(event.target.value)}
          >
            {ITEM_UNITS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="product-brands">Marcas</Label>
          <Input
            id="product-brands"
            value={brands}
            onChange={(event) => setBrands(event.target.value)}
            placeholder="Hellmann's, Heinz"
          />
        </div>
        <Button type="button" onClick={handleSave} disabled={pending || !name.trim()}>
          Registrar
        </Button>
      </div>
      {products.length > 0 ? (
        <ul className="space-y-1 text-sm">
          {products.map((product) => (
            <li key={product.id}>
              <span className="font-medium">{product.name}</span>
              <span className="text-muted-foreground">
                {" "}
                · {product.defaultUnit}
                {product.brands.length > 0 ? ` · ${product.brands.join(", ")}` : " · sem marca"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
