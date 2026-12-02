import { ImportForm } from "@/components/cartao/import-form";
import { getAccounts } from "@/lib/actions/accounts";

export default async function ImportPage() {
  const accounts = await getAccounts();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Importar</h1>
        <p className="text-muted-foreground">
          Fatura do cartão (crédito) ou extrato da conta (débito). No débito, só entram os lançamentos que ainda não existem.
        </p>
      </div>
      <ImportForm accounts={accounts} />
    </div>
  );
}
