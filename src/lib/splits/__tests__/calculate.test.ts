import { describe, expect, it } from "vitest";
import {
  isCostDivision,
  selfShareCents,
  splitAmongParticipants,
  splitEqually,
  splitEquallyAmongOthers,
  splitFull,
  splitsFromRule,
  validateSplits,
} from "@/lib/splits/calculate";

describe("splitEqually", () => {
  it("divides equally with odd cents", () => {
    const result = splitEqually(10001, ["a", "b"]);
    expect(result).toEqual([
      { personId: "a", amountCents: 5001 },
      { personId: "b", amountCents: 5000 },
    ]);
  });

  it("divides among three people", () => {
    const result = splitEqually(100, ["a", "b", "c"]);
    const sum = result.reduce((s, r) => s + r.amountCents, 0);
    expect(sum).toBe(100);
    expect(result).toHaveLength(3);
  });
});

describe("isCostDivision", () => {
  it("reconhece pai e tio com a conta inteira e ignora um reembolso de uma pessoa só", () => {
    expect(isCostDivision(579910, [289955, 289955])).toBe(true);
    expect(isCostDivision(579910, [579910])).toBe(false);
    expect(isCostDivision(10000, [5000])).toBe(false);
  });
});

describe("splitAmongParticipants", () => {
  it("divide a conta ao meio entre pai e tio, sem sobrar para você", () => {
    const result = splitAmongParticipants(579910, ["pai", "tio"], false);
    expect(result.splits).toEqual([
      { personId: "pai", amountCents: 289955 },
      { personId: "tio", amountCents: 289955 },
    ]);
    expect(result.selfCents).toBe(0);
    expect(result.splits.reduce((sum, split) => sum + split.amountCents, 0) + result.selfCents).toBe(579910);
  });

  it("deixa a outra metade com você quando só uma pessoa entra", () => {
    const result = splitAmongParticipants(579910, ["tio"], true);
    expect(result.splits).toEqual([{ personId: "tio", amountCents: 289955 }]);
    expect(result.selfCents).toBe(289955);
  });
});

describe("splitEquallyAmongOthers", () => {
  it("splits 50/50 when one other person is selected", () => {
    const result = splitEquallyAmongOthers(100, ["namorada"]);
    expect(result).toEqual([{ personId: "namorada", amountCents: 50 }]);
    expect(selfShareCents(100, result)).toBe(50);
  });

  it("splits among two others plus self", () => {
    const result = splitEquallyAmongOthers(100, ["pai", "namorada"]);
    const sum = result.reduce((s, r) => s + r.amountCents, 0);
    expect(sum).toBe(67);
    expect(selfShareCents(100, result)).toBe(33);
    expect(result).toHaveLength(2);
  });

  it("handles odd cents with one other person", () => {
    const result = splitEquallyAmongOthers(10001, ["namorada"]);
    expect(result).toEqual([{ personId: "namorada", amountCents: 5001 }]);
    expect(selfShareCents(10001, result)).toBe(5000);
  });
});

describe("splitsFromRule", () => {
  it("applies full rule", () => {
    expect(splitsFromRule(9000, "full", ["pai"])).toEqual([
      { personId: "pai", amountCents: 9000 },
    ]);
  });

  it("applies equal rule including self", () => {
    const result = splitsFromRule(100, "equal", ["namorada"]);
    expect(result).toEqual([{ personId: "namorada", amountCents: 50 }]);
  });
});

describe("splitFull", () => {
  it("assigns full amount to one person", () => {
    expect(splitFull("pai", 9000)).toEqual([{ personId: "pai", amountCents: 9000 }]);
  });
});

describe("validateSplits", () => {
  it("rejects sum exceeding total", () => {
    const result = validateSplits(100, [
      { personId: "a", amountCents: 60 },
      { personId: "b", amountCents: 50 },
    ]);
    expect(result.valid).toBe(false);
  });

  it("accepts partial assignment", () => {
    const result = validateSplits(100, [{ personId: "a", amountCents: 50 }]);
    expect(result.valid).toBe(true);
  });

  it("accepts empty splits", () => {
    expect(validateSplits(100, []).valid).toBe(true);
  });
});
