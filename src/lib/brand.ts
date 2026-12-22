// What client components need to know about the outlet's brand. Plain data.
export type Brand = { id: string; name: string; city: string; logoDir: string; vegOnly: boolean };
export const ABU_BRAND: Brand = { id: "abu", name: "Abu & Beyond", city: "Mount Abu", logoDir: "/brand", vegOnly: false };
export const brandLogo = (b: Pick<Brand, "logoDir">, file: string) => `${b.logoDir}/${file}`;
