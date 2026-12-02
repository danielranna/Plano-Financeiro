"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  addProductBrand,
  deleteCatalogProduct,
  removeProductBrand,
  saveCatalogProduct,
  updateCatalogProduct,
} from "@/lib/actions/purchases";
import { ITEM_UNITS } from "@/lib/purchases/catalog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface ManagedProduct {
  id: string;
  name: string;
  defaultUnit: string;
  brands: string[];
}

function ProductCard({ product }: { product: ManagedProduct }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(product.name);
  const [unit, setUnit] = useState(product.defaultUnit);
  const [brand, setBrand] = useState("");

  function save() {
    startTransition(async () => {
      try {
        await updateCatalogProduct({ id: product.id, name, unit });
        toast.success("Produto atualizado");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao salvar");
      }
    });
  }

  function addBrand() {
    const next = brand.trim();
    if (!next) return;
    startTransition(async () => {
      try {
        await addProductBrand({ productId: product.id, name: next });
        setBrand("");
        toast.success("Marca adicionada");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao adicionar marca");
      }
    });
  }

  function removeBrand(current: string) {
    startTransition(async () => {
      try {
        await removeProductBrand({ productId: product.id, name: current });
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao tirar marca");
      }
    });
  }

  function removeProduct() {
    if (!window.confirm(`Apagar ${product.name}? As compras antigas continuam, só deixam de apontar para este cadastro.`)) {
      return;
    }
    startTransition(async () => {
      try {
        await deleteCatalogProduct(product.id);
        toast.success("Produto apagado");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao apagar");
      }
    });
  }

  return (
    <article className="space-y-4 rounded-xl border bg-card p-4">
      <div className="grid gap-3 md:grid-cols-[1fr_120px_auto_auto] md:items-end">
        <div className="space-y-2">
          <Label htmlFor={`name-${product.id}`}>Produto</Label>
          <Input id={`name-${product.id}`} value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`unit-${product.id}`}>Unidade</Label>
          <select
            id={`unit-${product.id}`}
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
        <Button type="button" onClick={save} disabled={pending || !name.trim()}>
          Salvar
        </Button>
        <Button type="button" variant="outline" onClick={removeProduct} disabled={pending}>
          Apagar
        </Button>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Marcas</p>
        <div className="flex flex-wrap gap-2">
          {product.brands.length === 0 ? <span className="text-sm text-muted-foreground">Sem marca</span> : null}
          {product.brands.map((current) => (
            <button
              key={current}
              type="button"
              className="rounded-full border px-3 py-1 text-sm hover:bg-muted"
              onClick={() => removeBrand(current)}
              disabled={pending}
              title="Tirar marca"
            >
              {current} ×
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Input
            value={brand}
            onChange={(event) => setBrand(event.target.value)}
            placeholder="Nova marca"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addBrand();
              }
            }}
          />
          <Button type="button" variant="outline" onClick={addBrand} disabled={pending || !brand.trim()}>
            Adicionar
          </Button>
        </div>
      </div>
    </article>
  );
}

export function ProductManager({ products }: { products: ManagedProduct[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [unit, setUnit] = useState<string>("un");
  const [brands, setBrands] = useState("");

  function create() {
    startTransition(async () => {
      try {
        await saveCatalogProduct({ name, unit, brands });
        setName("");
        setBrands("");
        toast.success("Produto criado");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao criar");
      }
    });
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Novo produto</h2>
        <div className="grid gap-3 md:grid-cols-[1fr_120px_1fr_auto] md:items-end">
          <div className="space-y-2">
            <Label htmlFor="new-product">Nome</Label>
            <Input id="new-product" value={name} onChange={(event) => setName(event.target.value)} placeholder="Maionese" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-unit">Unidade</Label>
            <select
              id="new-unit"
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
            <Label htmlFor="new-brands">Marcas</Label>
            <Input
              id="new-brands"
              value={brands}
              onChange={(event) => setBrands(event.target.value)}
              placeholder="Hellmann's, Heinz"
            />
          </div>
          <Button type="button" onClick={create} disabled={pending || !name.trim()}>
            Criar
          </Button>
        </div>
      </section>

      {products.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum produto ainda. Crie o primeiro ou detalhe uma compra.</p>
      ) : (
        <div className="space-y-3">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
