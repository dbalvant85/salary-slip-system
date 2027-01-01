// @ts-ignore The shared ESM renderer is exercised by the Cloudflare Workers compatibility suite.
import { renderMonthlySalaryBillPdf } from "../../monthly-bill-pdf/src/renderer.mjs";
import devanagariAsset from "../assets/NotoSansDevanagari-Regular.ttf";
import latinAsset from "../assets/NotoSans-Regular.ttf";

const toBytes = (asset: ArrayBuffer | Uint8Array): Uint8Array =>
  asset instanceof Uint8Array ? asset : new Uint8Array(asset);

export async function renderMonthlyBillPdf(snapshot: unknown): Promise<Uint8Array> {
  const bytes = await renderMonthlySalaryBillPdf(snapshot as any, {
    devanagariFont: toBytes(devanagariAsset),
    latinFont: toBytes(latinAsset),
  });
  return bytes as Uint8Array;
}
