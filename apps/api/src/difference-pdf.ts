export async function renderDifferenceBillPdf(snapshot:unknown):Promise<Uint8Array>{
 // @ts-ignore Shared ESM renderer is bundled by Wrangler and validated in workerd.
 const renderer=await import("../../monthly-bill-pdf/src/difference-renderer.mjs");
 const [dev,latin]=await Promise.all([import("../assets/NotoSansDevanagari-Regular.ttf"),import("../assets/NotoSans-Regular.ttf")]);
 const toBytes=(v:ArrayBuffer|Uint8Array)=>v instanceof Uint8Array?v:new Uint8Array(v);
 return await (renderer as any).renderDifferenceBillPdf(snapshot as any,{devanagariFont:toBytes(dev.default),latinFont:toBytes(latin.default)}) as Uint8Array;
}
