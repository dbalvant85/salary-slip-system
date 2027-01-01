import PDFDocument,{registerStdFonts} from "pdfkit";
import Helvetica from "pdfkit/standard-fonts/Helvetica";
import * as fontkit from "fontkit";
import {IndicShaper} from "fontkit/shapers/IndicShaper";
registerStdFonts(Helvetica);fontkit.registerShaper(IndicShaper);
const W=841.89,H=595.28,M=24;
const fmt=n=>"₹ "+new Intl.NumberFormat("en-IN",{maximumFractionDigits:0}).format(Number(n)||0);
const sum=(a,k)=>a.reduce((v,r)=>v+(Number(r[k])||0),0);
let fonts=null;
const bytes=v=>v instanceof Uint8Array?v:v instanceof ArrayBuffer?new Uint8Array(v):null;
function label(doc,s,x,y,w,h,size=8,bold=false,align="left"){
 doc.save().font("Deva").fontSize(size).fillColor("#17233f");
 const parts=String(s??"").match(/[\u0900-\u097F]+|[^\u0900-\u097F]+/gu)||[String(s??"")];
 const widths=parts.map(p=>{const dev=/[\u0900-\u097F]/u.test(p);doc.font(dev?"Deva":"Latin");return{p,dev,w:doc.widthOfString(p)}});
 const total=widths.reduce((n,p)=>n+p.w,0);let xx=x+(align==="center"?Math.max(2,(w-total)/2):align==="right"?Math.max(6,w-total-6):6);
 for(const p of widths){doc.font(p.dev?"Deva":"Latin").fontSize(size).text(p.p,xx,y+Math.max(2,(h-size*1.25)/2),{lineBreak:false,stroke:bold,fill:true});xx+=p.w;}
 doc.restore();
}
function cell(doc,s,x,y,w,h,align="left",bold=false,fill=null){
 doc.save().lineWidth(.45).strokeColor("#94a3b8");
 if(fill)doc.fillColor(fill).rect(x,y,w,h).fill();
 doc.rect(x,y,w,h).stroke().restore();label(doc,s,x,y,w,h,7.5,bold,align);
}
function heading(doc,school,from,to,page){
 label(doc,"वेतन फरक बिल — DRAWN / DUE विवरण",M,16,W-2*M,24,14,true,"center");
 label(doc,school,M,42,W-2*M,18,10,true,"center");
 label(doc,"कालावधी : "+from+" ते "+to,M,62,W-2*M,15,8.5,true,"center");
 label(doc,"Page "+page,W-M-70,14,70,18,9,true,"right");
 doc.save().lineWidth(1).strokeColor("#1e3a5f").moveTo(M,82).lineTo(W-M,82).stroke().restore();
}
function employeeTable(doc,employee,rows,x,y,width){
 const components=[
  ["मूळ वेतन","drawnBasic","dueBasic","basicDifference"],
  ["ग्रेड पे","drawnGrade","dueGrade","gradeDifference"],
  ["महागाई भत्ता","drawnDa","dueDa","daDifference"],
  ["घरभाडे भत्ता","drawnHra","dueHra","hraDifference"],
  ["वाहतूक भत्ता","drawnTa","dueTa","taDifference"],
  ["एकूण","drawnTotal","dueTotal","difference"]
 ];
 const cols=[{w:width*.34},{w:width*.22},{w:width*.22},{w:width*.22}];
 label(doc,employee.name+" • "+employee.designation,x,y,width,20,9,true);
 y+=22;
 const heads=["तपशील","DRAWN","DUE","फरक"];
 let xx=x;heads.forEach((s,i)=>{cell(doc,s,xx,y,cols[i].w,18,"center",true,"#e8eef6");xx+=cols[i].w;});y+=18;
 const aggregate=components.map(([name,a,b,d])=>({name,drawn:sum(rows,a),due:sum(rows,b),difference:sum(rows,d)}));
 for(const r of aggregate){xx=x;const total=r.name==="एकूण";[r.name,fmt(r.drawn),fmt(r.due),fmt(r.difference)].forEach((s,i)=>{cell(doc,s,xx,y,cols[i].w,18,i===0?"left":"right",total,total?"#eaf1f8":null);xx+=cols[i].w;});y+=18;}
 return y;
}
export function renderDifferenceBillPdf(data,{devanagariFont,latinFont}={}){
 if(!data||!Array.isArray(data.employees)||!Array.isArray(data.rows)||!data.from||!data.to)throw Error("Invalid Difference Bill snapshot.");
 const df=bytes(devanagariFont),lf=bytes(latinFont);if(!df||!lf)throw Error("Local font byte arrays required.");
 if(!fonts)fonts={dev:fontkit.create(df),latin:fontkit.create(lf)};
 const doc=new PDFDocument({size:"A4",layout:"landscape",margin:M,compress:false});
 doc.registerFont("Deva",fonts.dev);doc.registerFont("Latin",fonts.latin);
 const chunks=[];const done=new Promise((resolve,reject)=>{doc.on("data",x=>chunks.push(x));doc.on("error",reject);doc.on("end",()=>{const size=chunks.reduce((n,x)=>n+x.length,0),out=new Uint8Array(size);let p=0;for(const x of chunks){out.set(x,p);p+=x.length;}resolve(out);});});
 const primary=data.employees.some(e=>e.department==="PRIMARY"),secondary=data.employees.some(e=>e.department==="SECONDARY");
 const school=primary&&secondary?"श्रीभिमाशंकर प्राथमिक व माध्यमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक":
 primary?"श्रीभिमाशंकर प्राथमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक":
 "श्रीभिमाशंकर माध्यमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक";
 // Locked cover page: header only; employee data begins on page 2.
 heading(doc,school,data.from,data.to,1);
 label(doc,"किर्द फरक तपशील",M,112,W-2*M,20,11,true,"center");
 label(doc,"DRAWN = प्रत्यक्ष अदा केलेले वेतन  |  DUE = देय वेतन  |  फरक = DUE − DRAWN",M,140,W-2*M,18,8.5,false,"center");
 label(doc,"सदर विवरण निवडलेल्या कालावधीतील प्रभावी वेतन इतिहासावर आधारित आहे.",M,166,W-2*M,18,8,false,"center");
 doc.addPage({size:"A4",layout:"landscape",margin:M});
 const grouped=new Map(data.employees.map(e=>[e.id,data.rows.filter(r=>r.employeeId===e.id)]));
 const employees=[...data.employees].sort((a,b)=>a.department.localeCompare(b.department)||a.employeeOrder-b.employeeOrder);
 let page=2;
 for(let i=0;i<employees.length;i+=2){
  if(i>0)doc.addPage({size:"A4",layout:"landscape",margin:M});
  heading(doc,school,data.from,data.to,page++);
  const first=employees[i],second=employees[i+1];
  const r1=grouped.get(first.id)||[];
  employeeTable(doc,first,r1,M,96,W-2*M);
  if(second){
   doc.save().lineWidth(.65).strokeColor("#94a3b8").moveTo(M,330).lineTo(W-M,330).stroke().restore();
   employeeTable(doc,second,grouped.get(second.id)||[],M,342,W-2*M);
  }
  label(doc,"कर्मचारी : "+(i+1)+"–"+Math.min(i+2,employees.length)+" / "+employees.length,M,H-28,W-2*M,14,7,false,"right");
 }
 doc.addPage({size:"A4",layout:"landscape",margin:M});
 heading(doc,school,data.from,data.to,page);
 label(doc,"एकत्रित सारांश",M,98,W-2*M,22,12,true,"center");
 const totals=data.totals||{};
 const summary=[["Basic फरक",totals.basic],["Grade Pay फरक",totals.grade],["DA फरक",totals.da],["HRA फरक",totals.hra],["TA फरक",totals.ta],["एकूण फरक",totals.difference]];
 let y=140;for(const [k,v] of summary){cell(doc,k,220,y,220,24,"left",k==="एकूण फरक",k==="एकूण फरक"?"#eaf1f8":null);cell(doc,fmt(v),440,y,180,24,"right",k==="एकूण फरक",k==="एकूण फरक"?"#eaf1f8":null);y+=24;}
 cell(doc,"सकारात्मक थकबाकी",220,y+12,220,26,"left",true,"#e8eef6");cell(doc,fmt(data.positiveArrears),440,y+12,180,26,"right",true,"#e8eef6");
 cell(doc,"Recovery",220,y+38,220,26,"left",true,"#e8eef6");cell(doc,fmt(data.recovery),440,y+38,180,26,"right",true,"#e8eef6");
 cell(doc,"Net Difference",220,y+64,220,28,"left",true,"#dce8f5");cell(doc,fmt(data.netDifference),440,y+64,180,28,"right",true,"#dce8f5");
 doc.end();return done.then(out=>{if(out.length<1000)throw Error("PDF output is empty.");return out;});
}
