export async function renderMonthlyBillPdf(snapshot: unknown): Promise<Uint8Array> {
  // Load font assets lazily so Node-based API tests do not try to load binary TTF modules.
  // @ts-ignore The shared ESM renderer is bundled by Wrangler and validated in workerd.
  const rendererModule = await import("../../monthly-bill-pdf/src/renderer.mjs");
  const [devanagariModule, latinModule] = await Promise.all([
    import("../assets/NotoSansDevanagari-Regular.ttf"),
    import("../assets/NotoSans-Regular.ttf"),
  ]);
  const toBytes = (asset: ArrayBuffer | Uint8Array): Uint8Array =>
    asset instanceof Uint8Array ? asset : new Uint8Array(asset);
  const result = await (rendererModule as any).renderMonthlySalaryBillPdf(snapshot as any, {
    devanagariFont: toBytes(devanagariModule.default),
    latinFont: toBytes(latinModule.default),
  });
  return result as Uint8Array;
}
