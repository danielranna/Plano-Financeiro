import { describe, expect, it } from "vitest";
import { formatUsagePhrase, usageForecasts } from "@/lib/purchases/usage";

describe("ritmo de uso", () => {
  it("traduz 7 detergentes em 14 dias para 1 a cada 2 dias", () => {
    expect(formatUsagePhrase(7, 14)).toBe("1 a cada 2 dias");
  });

  it("estima o fim do estoque pelo ritmo da compra anterior", () => {
    const [forecast] = usageForecasts(
      [
        { name: "Detergente", date: "2026-11-01", quantity: 7, unit: "un" },
        { name: "Detergente", date: "2026-11-15", quantity: 7, unit: "un" },
      ],
      "2026-11-15"
    );

    expect(forecast.phrase).toBe("1 a cada 2 dias");
    expect(forecast.basis).toBe("7 un duraram 14 dias");
    expect(forecast.daysRemaining).toBe(14);
    expect(forecast.runsOutAt).toBe("2026-11-29");
    expect(forecast.status).toBe("ok");
  });

  it("avisa quando falta pouco e quando o prazo já passou", () => {
    const samples = [
      { name: "Detergente", date: "2026-11-01", quantity: 7, unit: "un" },
      { name: "Detergente", date: "2026-11-15", quantity: 7, unit: "un" },
    ];

    expect(usageForecasts(samples, "2026-11-27")[0].status).toBe("perto");
    expect(usageForecasts(samples, "2026-11-30")[0].status).toBe("acabou");
  });

  it("não calcula com uma compra só", () => {
    const [forecast] = usageForecasts(
      [{ name: "Detergente", date: "2026-11-01", quantity: 7, unit: "un" }],
      "2026-11-20"
    );
    expect(forecast.status).toBe("poucos_dados");
    expect(forecast.phrase).toBeNull();
  });
});
