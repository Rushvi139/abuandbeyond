import { afterEach, describe, expect, it } from "vitest";
import { defaultOutlet, isOutlet, outletForHost, outletIds, runForOutlet, schemaOf, storedOutlet } from "./outlet-core";

const env = { ...process.env };
afterEach(() => { process.env = { ...env }; });

describe("outlets", () => {
  it("is Abu only unless more are listed", () => {
    delete process.env.OUTLET_IDS;
    expect(outletIds()).toEqual(["abu"]);
    expect(isOutlet("pushkar")).toBe(false);
    process.env.OUTLET_IDS = "abu,pushkar";
    expect(isOutlet("pushkar")).toBe(true);
    expect(isOutlet("public; drop table orders")).toBe(false);
  });
  it("keeps Abu's data in public and each other outlet in its own schema", () => {
    expect(schemaOf("abu")).toBe("public");
    expect(schemaOf("pushkar")).toBe("pushkar");
  });
  it("picks the outlet from the domain", () => {
    process.env.OUTLET_IDS = "abu,pushkar";
    process.env.OUTLET_HOSTS = "pushkar=pushkarandbeyond.in|www.pushkarandbeyond.in|pb.flowconnect.sbs";
    expect(outletForHost("pushkarandbeyond.in")).toBe("pushkar");
    expect(outletForHost("PB.flowconnect.sbs:443")).toBe("pushkar");
    expect(outletForHost("abuandbeyond.in")).toBeNull();
    expect(defaultOutlet()).toBe("abu");
  });
  it("ignores a domain for an outlet this server doesn't run", () => {
    process.env.OUTLET_IDS = "abu";
    process.env.OUTLET_HOSTS = "pushkar=pushkarandbeyond.in";
    expect(outletForHost("pushkarandbeyond.in")).toBeNull();
  });
  it("runs work for one outlet at a time", () => {
    process.env.OUTLET_IDS = "abu,pushkar";
    expect(runForOutlet("pushkar", () => storedOutlet())).toBe("pushkar");
    expect(storedOutlet()).toBeUndefined();
    expect(() => runForOutlet("nope", () => 1)).toThrow();
  });
});
