import test from "node:test";
import assert from "node:assert/strict";
import {calculateDifferenceBill,differenceMonthSequence,type DifferenceHistoryEntry,type DifferenceEmployee} from "./difference-bill.ts";

const employee:DifferenceEmployee={id:"e1",name:"कर्मचारी एक",department:"PRIMARY",designation:"शिक्षक",employeeOrder:1,gradePayApplicable:true};
function history(from="2026-01",to="2026-02"):DifferenceHistoryEntry[]{
 const rows:DifferenceHistoryEntry[]=[];
 for(const side of ["DRAWN","DUE"] as const)for(const component of ["BASIC","DA","HRA","TA"] as const){
  const due=side==="DUE";
  rows.push({employeeId:"e1",side,component,from,to,
   value:component==="BASIC"?(due?52000:50000):component==="DA"?(due?55:50):component==="HRA"?10:(due?1500:1350),
   ...(component==="BASIC"?{gradePay:4200}:{})});
 }
 return rows;
}

test("builds inclusive month sequence across financial years",()=>{
 assert.deepEqual(differenceMonthSequence("2026-12","2027-02"),["2026-12","2027-01","2027-02"]);
 assert.throws(()=>differenceMonthSequence("2027-02","2027-01"),/period/);
 assert.throws(()=>differenceMonthSequence("2026-13","2027-01"),/period/);
});

test("calculates DRAWN and DUE components with rounded DA/HRA and separate totals",()=>{
 const out=calculateDifferenceBill({from:"2026-01",to:"2026-01",employees:[employee],history:history("2026-01","2026-01")});
 assert.equal(out.missing.length,0);
 const row=out.result!.rows[0];
 assert.equal(row.drawnDa,27100); // (50,000 + 4,200) * 50%
 assert.equal(row.dueDa,30910); // (52,000 + 4,200) * 55%
 assert.equal(row.drawnHra,5000);
 assert.equal(row.dueHra,5200);
 assert.equal(row.drawnTotal,80650);
 assert.equal(row.dueTotal,83810);
 assert.equal(row.difference,3160);
 assert.equal(out.result!.totals.difference,3160);
 assert.equal(out.result!.positiveArrears,3160);
 assert.equal(out.result!.recovery,0);
});

test("refuses to calculate when any of eight history streams are missing",()=>{
 const incomplete=history("2026-01","2026-01").filter(x=>!(x.side==="DUE"&&x.component==="HRA"));
 const out=calculateDifferenceBill({from:"2026-01",to:"2026-01",employees:[employee],history:incomplete});
 assert.equal(out.result,null);
 assert.deepEqual(out.missing[0].missing,["DUE HRA"]);
});

test("detects overlapping effective history instead of choosing an arbitrary row",()=>{
 const rows=history("2026-01","2026-02");
 rows.push({...rows[0],from:"2026-02",to:"2026-03",value:51000});
 assert.throws(()=>calculateDifferenceBill({from:"2026-02",to:"2026-02",employees:[employee],history:rows}),/Overlapping/);
});

test("separates positive arrears and negative recovery without netting away audit values",()=>{
 const rows=history("2026-01","2026-02");
 const dueBasic=rows.find(x=>x.side==="DUE"&&x.component==="BASIC")!;
 dueBasic.value=49000;
 const out=calculateDifferenceBill({from:"2026-01",to:"2026-02",employees:[employee],history:rows});
 assert.ok(out.result);
 assert.ok(out.result!.rows.every(x=>x.difference<0));
 assert.equal(out.result!.positiveArrears,0);
 assert.equal(out.result!.recovery,Math.abs(out.result!.netDifference));
});

test("rejects invalid percentage, negative values and duplicate employee IDs",()=>{
 const rows=history("2026-01","2026-01");
 rows[1].value=-1;
 assert.throws(()=>calculateDifferenceBill({from:"2026-01",to:"2026-01",employees:[employee],history:rows}),/non-negative/);
 assert.throws(()=>calculateDifferenceBill({from:"2026-01",to:"2026-01",employees:[employee,employee],history:history("2026-01","2026-01")}),/unique/);
});
