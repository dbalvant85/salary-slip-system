import { useMemo } from "react";
import { CheckCircle2, AlertTriangle, ShieldCheck, Save } from "lucide-react";
import type { MonthlySalaryPreview } from "./api";

type Props = {
  preview: MonthlySalaryPreview;
  busy: boolean;
  draftSaved: boolean;
  onSaveDraft: () => void;
};

export default function MonthlyReview({ preview, busy, draftSaved, onSaveDraft }: Props) {
  const checks = useMemo(() => {
    const roleGross = preview.roleSummaries.reduce((sum, role) => sum + role.grossAmount, 0);
    const lineGross = preview.lines.reduce((sum, line) => sum + line.grossAmount, 0);
    const lineDeductions = preview.lines.reduce((sum, line) => sum + line.totalDeductions, 0);
    const lineNet = preview.lines.reduce((sum, line) => sum + line.netSalary, 0);
    const orderValid = preview.lines.every((line, index, rows) => index === 0 || rows[index - 1].employeeOrder <= line.employeeOrder);
    const noPayValid = preview.lines.every(line => line.salaryPayable || (
      line.grossAmount === 0 && line.totalDeductions === 0 && line.netSalary === 0 &&
      line.rtgsAmount === 0 && line.chequeAmount === 0
    ));
    const valuesValid = preview.lines.every(line =>
      [line.grossAmount, line.totalDeductions, line.netSalary, line.rtgsAmount, line.chequeAmount].every(Number.isSafeInteger) &&
      line.grossAmount >= 0 && line.totalDeductions >= 0 && line.netSalary >= 0
    );
    return [
      { label: "कर्मचारी गणना आणि क्रम", detail: preview.lines.length + " कर्मचारी", passed: preview.lines.length > 0 && orderValid },
      { label: "पदनिहाय Gross ताळमेळ", detail: "फरक ₹" + (roleGross - lineGross), passed: roleGross === lineGross },
      { label: "एकूण कपात आणि Net Salary", detail: "कपात ₹" + lineDeductions + " · Net ₹" + lineNet, passed: lineDeductions === preview.totals.deductions && lineNet === preview.totals.net },
      { label: "RTGS आणि CHEQUE तपासणी", detail: "RTGS ₹" + preview.totals.rtgs + " · CHEQUE ₹" + preview.totals.cheque, passed: preview.totals.rtgs === preview.totals.net && preview.lines.every(line => line.chequeAmount === line.ndstAmount) },
      { label: "वेतन देय नाही असलेले कर्मचारी", detail: "अशा कर्मचाऱ्यांचे वेतन व कपात शून्य", passed: noPayValid },
      { label: "रक्कम आणि गणना वैधता", detail: "पूर्णांक रुपये आणि ऋण रक्कम नाही", passed: valuesValid }
    ];
  }, [preview]);
  const passed = checks.filter(check => check.passed).length;
  const allPassed = passed === checks.length;
  return <section className="panel monthly-review">
    <div className="panel-head">
      <div><h3><ShieldCheck size={18}/> Monthly Review – अंतिम पडताळणी</h3><p>Draft जतन करण्यापूर्वी खालील सर्व आर्थिक तपासण्या पूर्ण होणे आवश्यक आहे.</p></div>
      <span className={allPassed ? "status" : "import-error"}>{passed}/{checks.length} तपासण्या योग्य</span>
    </div>
    <div className="review-checks">
      {checks.map(check => <div className="review-check" key={check.label}>
        {check.passed ? <CheckCircle2 className="review-ok" size={19}/> : <AlertTriangle className="review-fail" size={19}/>}
        <div><b>{check.label}</b><small>{check.detail}</small></div>
        <strong>{check.passed ? "योग्य" : "तपासा"}</strong>
      </div>)}
    </div>
    {!allPassed && <p className="error">एक किंवा अधिक पडताळण्या अपूर्ण आहेत. Draft जतन करता येणार नाही.</p>}
    <div className="review-actions">
      {draftSaved && <span className="status">Draft जतन झाले</span>}
      <button className="primary" disabled={busy || !allPassed || draftSaved} onClick={onSaveDraft}><Save size={15}/> Draft Bill जतन करा</button>
    </div>
    <p className="form-hint">ही Monthly Review पडताळणी आहे. Approval Checklist, Administrator Final Lock आणि नेमका २ पानांचा Professional PDF अद्याप स्वतंत्रपणे पूर्ण करणे आवश्यक आहे.</p>
  </section>;
}
