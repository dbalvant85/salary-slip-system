import PDFDocument, { registerStdFonts } from "pdfkit";
import Helvetica from "pdfkit/standard-fonts/Helvetica";
import * as fontkit from "fontkit";
import { IndicShaper } from "fontkit/shapers/IndicShaper";

registerStdFonts(Helvetica);
fontkit.registerShaper(IndicShaper);
const PAGE_H=595.28,M=24;
const PRIMARY=["मुख्याध्यापक","शिक्षक","व. अधीक्षक","स्वयंपाकी","कामाठी","मदतनीस"];
const SECONDARY=["मुख्याध्यापक","शिक्षक","लिपीक","प्र. परिचर","शिपाई","स्वयंपाकी","कामाठी"];
const moneyFormat=new Intl.NumberFormat("en-IN",{maximumFractionDigits:0});
const money=n=>"₹ "+moneyFormat.format(Number(n)||0);
const sum=(rows,key)=>rows.reduce((a,r)=>a+(Number(r[key])||0),0);
const months=["जानेवारी","फेब्रुवारी","मार्च","एप्रिल","मे","जून","जुलै","ऑगस्ट","सप्टेंबर","ऑक्टोबर","नोव्हेंबर","डिसेंबर"];
function validate(d){
 if(!d?.bill||!Array.isArray(d.lines)||!Array.isArray(d.roleSummaries))throw Error("Invalid immutable bill snapshot");
 if(!d.bill.id||!d.bill.salary_month||!["PRIMARY","SECONDARY"].includes(d.bill.department_code)||!Number.isInteger(d.bill.version_number))throw Error("Invalid bill identity snapshot");
 const ids=d.lines.map(x=>x.employeeOrder);
 if(ids.some(x=>!Number.isInteger(x)||x<1)||new Set(ids).size!==ids.length)throw Error("Invalid or duplicate employee order");
 if(d.lines.some(x=>![x.basicPay,x.grossAmount,x.totalDeductions,x.netSalary].every(Number.isFinite)))throw Error("Invalid salary amount");
}
function text(doc,value,x,y,w,h,size=6,align="left",bold=false){
 const s=String(value??"");doc.save().font("NotoDevanagari").fontSize(size).fillColor("#172033").strokeColor("#172033").lineWidth(bold?.14:0);
 doc.markContent("Span",{actual:s,lang:"mr-IN"});
 const runs=s.match(/[\u0900-\u097F]+|[^\u0900-\u097F]+/gu)||[s];
 const devAsc=cachedFontSet.df.ascent/cachedFontSet.df.unitsPerEm,latinAsc=cachedFontSet.lf.ascent/cachedFontSet.lf.unitsPerEm;const measured=runs.map(r=>{const dev=/[\u0900-\u097F]/u.test(r);doc.font(dev?"NotoDevanagari":"NotoLatin").fontSize(size);return{r,dev,width:doc.widthOfString(r),baselineOffset:dev?0:(devAsc-latinAsc)*size};});
 const totalWidth=measured.reduce((n,r)=>n+r.width,0);
 let cx=x+(align==="center"?Math.max(2,(w-totalWidth)/2):align==="right"?Math.max(10,w-totalWidth-10):8);
 for(const run of measured){doc.font(run.dev?"NotoDevanagari":"NotoLatin").fontSize(size);const verticalY=y+Math.max(2,(h-size*1.3)/2)+run.baselineOffset;doc.text(run.r,cx,verticalY,{lineBreak:false,stroke:bold,fill:true});cx+=run.width;}
 doc.endMarkedContent();doc.restore();
}
function cell(doc,v,x,y,w,h,size=6,align="left",bold=false,bg=null){doc.save();if(bg){doc.fillColor(bg).rect(x,y,w,h).fill();}doc.lineWidth(.35).strokeColor("#64748b").rect(x,y,w,h).stroke().restore();text(doc,v,x,y,w,h,size,align,bold);}
function drawTable(doc,rows,cols,x,y,rh,fs=5.8,head=true){
 let yy=y;if(head){let xx=x;for(const c of cols){cell(doc,c.label,xx,yy,c.w,rh,fs,"center",true,"#e8eef6");xx+=c.w;}yy+=rh;}
 for(const row of rows){let xx=x;const total=!!row.__total;for(const c of cols){cell(doc,c.get(row),xx,yy,c.w,rh,fs,c.a||"left",total,total?"#e4edf7":null);xx+=c.w;}yy+=rh;}return yy;
}
const fontBytes = value => value instanceof Uint8Array ? value : value instanceof ArrayBuffer ? new Uint8Array(value) : null;
let cachedFontSet=null;
export function renderMonthlySalaryBillPdf(data,{devanagariFont,latinFont}={}){
 validate(data);
 const devanagariBytes=fontBytes(devanagariFont),latinBytes=fontBytes(latinFont);
 if(!devanagariBytes||!latinBytes)throw Error("Local font byte arrays required");
 if(!cachedFontSet)cachedFontSet={df:fontkit.create(devanagariBytes),lf:fontkit.create(latinBytes)};
 const {df,lf}=cachedFontSet;
 if(!df.characterSet.includes(0x092e)||!lf.characterSet.includes(65))throw Error("Required font glyph missing");
 const doc=new PDFDocument({size:"A4",layout:"landscape",margin:M,compress:false});
 doc.registerFont("NotoDevanagari",df);doc.registerFont("NotoLatin",lf);
 const chunks=[];const result=new Promise((resolve,reject)=>{doc.on("data",chunk=>chunks.push(chunk));doc.on("end",()=>{const size=chunks.reduce((n,chunk)=>n+chunk.length,0);const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}resolve(bytes);});doc.on("error",reject);});
 const b=data.bill,rows=[...data.lines].sort((a,c)=>a.employeeOrder-c.employeeOrder);
 const [year,mm]=b.salary_month.split("-").map(Number);if(!year||mm<1||mm>12)throw Error("Invalid salary month");
 const month=months[mm-1]+" "+year,fy=mm>=4?year+"–"+String(year+1).slice(-2):(year-1)+"–"+String(year).slice(-2);
 const school=b.department_code==="PRIMARY"?"श्रीभिमाशंकर प्राथमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक":"श्रीभिमाशंकर माध्यमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक";
 const header=p=>{text(doc,"मासिक पगार पत्रक",M,8,794,19,13.2,"center",true);text(doc,school,M,28,794,16,9.2,"center",true);doc.save().lineWidth(.8).strokeColor("#1e3a5f").roundedRect(353.5,42,135,18,6).stroke().restore();text(doc,"माहे "+month,353.5,43,135,15,8,"center",true);text(doc,"आर्थिक वर्ष "+fy,M,61,794,12,8,"center",true);doc.save().lineWidth(1.7).strokeColor("#1e3a5f").roundedRect(M+742,6,54,22,6).stroke().restore();text(doc,p,M+742,7,54,20,10,"center",true);if(p==="Page 1")doc.save().lineWidth(.45).strokeColor("#94a3b8").moveTo(M,79).lineTo(818,79).stroke().restore();};
 const c1=[{label:"अ.क्र.",w:24,get:r=>r.employeeOrder,a:"center"},{label:"कर्मचारी नाव",w:150,get:r=>r.employeeNameMr},{label:"बँक खाते क्रमांक",w:100,get:r=>r.bankAccountNumber||"—"},{label:"हुद्दा",w:70,get:r=>r.designation},... [["मूळ वेतन","basicPay"],["ग्रेड पे","gradePay"],["महागाई भत्ता","daAmount"],["घरभाडे","hraAmount"],["वाहन भत्ता","taAmount"],["फरक","approvedDifferenceAmount"],["एकूण वेतन","grossAmount"]].map(([label,k])=>({label,w:64,get:r=>money(r[k]),a:"center"}))];
 header("Page 1");
 const rh=18;
 const salaryTotal={__total:true,employeeOrder:"",employeeNameMr:"एकूण वेतन",bankAccountNumber:"",designation:"",basicPay:sum(rows,"basicPay"),gradePay:sum(rows,"gradePay"),daAmount:sum(rows,"daAmount"),hraAmount:sum(rows,"hraAmount"),taAmount:sum(rows,"taAmount"),approvedDifferenceAmount:sum(rows,"approvedDifferenceAmount"),grossAmount:sum(rows,"grossAmount")};
 const bottom=drawTable(doc,[...rows,salaryTotal],c1,M,86,rh,8.2);
 if(bottom>410)throw Error("Page 1 employee table exceeds capacity");
 const keys=[["GPF","gpfAmount"],["DCPS/NPS","dcpsNpsAmount"],["NDST","ndstAmount"],["P. Tax","ptaxAmount"],["Income Tax","incomeTaxAmount"],["इतर कपात","otherDeductionsAmount"],["एकूण कपात","totalDeductions"],["खात्यावर जमा","netSalary"]];
 const labels=b.department_code==="PRIMARY"?PRIMARY:SECONDARY;
 const roleFor=designation=>{const d=String(designation??"").trim();if(d.includes("मुख्याध्यापक"))return "मुख्याध्यापक";if(/शिक्षक|शिक्षिका/u.test(d))return "शिक्षक";if(d.includes("अधीक्षक"))return "व. अधीक्षक";if(d.includes("स्वयंपाकी"))return "स्वयंपाकी";if(d.includes("कामाठी"))return "कामाठी";if(d.includes("मदतनीस"))return "मदतनीस";if(d.includes("लिपीक"))return "लिपीक";if(d.includes("परिचर"))return "प्र. परिचर";if(d.includes("शिपाई"))return "शिपाई";return d;};
 const roles=labels.map(label=>{const chosen=rows.filter(r=>roleFor(r.designation)===label);return{label,count:chosen.length,gross:sum(chosen,"grossAmount")};});
 const summaryY=bottom+38;
 // Compact centered summary group: Part 1 170 pt + 30 pt gap + Part 2 170 pt.
 const part1X=236,part2X=436,summaryWidth=170;
 text(doc,"किर्द खतावणी तपशील — Part 1 : पदनिहाय वेतन",part1X,summaryY-18,summaryWidth,16,8.5,"center",true);
 text(doc,"किर्द खतावणी तपशील — Part 2 : कपात व खात्यावर जमा",part2X,summaryY-18,summaryWidth,16,8,"center",true);
 drawTable(doc,[...roles,...Array.from({length:Math.max(0,8-roles.length)},()=>({label:"",count:"",gross:0})),{__total:true,label:"एकूण",count:rows.length,gross:sum(rows,"grossAmount")}],[{label:"पदनाम",w:60,get:r=>r.label},{label:"कर्मचारी संख्या",w:50,get:r=>r.count,a:"center"},{label:"एकूण वेतन रक्कम",w:60,get:r=>r.label?money(r.gross):"",a:"center"}],part1X,summaryY,14,8);
 drawTable(doc,[...keys.map(([label,k])=>({label,amount:sum(rows,k)})),{__total:true,label:"एकूण (कपात + जमा)",amount:sum(rows,"totalDeductions")+sum(rows,"netSalary")}],[{label:"तपशील",w:85,get:r=>r.label},{label:"एकूण रक्कम",w:85,get:r=>money(r.amount),a:"center"}],part2X,summaryY,14,8);
 if(summaryY+9*14>PAGE_H-25)throw Error("Page 1 summary exceeds capacity");
 text(doc,"©Balvant Dabhade™",M+650,PAGE_H-22,165,12,6.5,"right");
 doc.addPage({size:"A4",layout:"landscape",margin:M});header("Page 2");
 const c2=[{label:"GPF Ac.No.",w:65,get:r=>r.gpfAccountNumber||"—"},{label:"कर्मचारी नाव",w:132,get:r=>r.employeeNameMr},... [["GPF Amount","gpfAmount",65],["NDST","ndstAmount",55],["DCPS/NPS","dcpsNpsAmount",62],["P.Tax","ptaxAmount",48],["Inc.Tax","incomeTaxAmount",50],["इतर","otherDeductionsAmount",48],["एकूण कपात","totalDeductions",70],["Net Salary","netSalary",68],["RTGS","rtgsAmount",65],["CHEQUE","chequeAmount",66]].map(([label,k,w])=>({label,w,get:r=>k==="gpfAmount"&&Number(r.dcpsNpsAmount||0)>0?"—":k==="dcpsNpsAmount"&&Number(r[k]||0)===0?"—":money(k==="otherDeductionsAmount"?r.otherDeductionsAmount+r.groupInsuranceAmount:r[k]),a:"center"}))];
 const p2rh=19;
 const c2ordered=[c2[0],c2[1],c2[2],c2[4],c2[3],...c2.slice(5)];
 const p2bottom=drawTable(doc,rows,c2ordered,M,86,p2rh,8);
 if(p2bottom>450)throw Error("Page 2 employee table exceeds capacity");
 const totalRow={gpfAccountNumber:"एकूण",gpfAmount:sum(rows,"gpfAmount"),ndstAmount:sum(rows,"ndstAmount"),dcpsNpsAmount:sum(rows,"dcpsNpsAmount"),ptaxAmount:sum(rows,"ptaxAmount"),incomeTaxAmount:sum(rows,"incomeTaxAmount"),otherDeductionsAmount:sum(rows,"otherDeductionsAmount")+sum(rows,"groupInsuranceAmount"),totalDeductions:sum(rows,"totalDeductions"),netSalary:sum(rows,"netSalary"),rtgsAmount:sum(rows,"rtgsAmount"),chequeAmount:sum(rows,"chequeAmount")};
 drawTable(doc,[{...totalRow,__total:true}],c2ordered,M,p2bottom,18,8,false);
 const ny=Math.max(p2bottom+18,390);text(doc,"टीप :",M,ny,794,14,7);
 text(doc,"©Balvant Dabhade™",M+650,PAGE_H-22,165,12,6.5,"right");
 doc.end();return result.then(bytes=>{if(bytes.length<1000)throw Error("PDF output is empty");return bytes;});
}
