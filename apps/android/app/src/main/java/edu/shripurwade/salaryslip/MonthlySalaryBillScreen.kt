package edu.shripurwade.salaryslip

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalContext
import android.content.ContentValues
import android.content.Intent
import android.graphics.Paint
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextUtils
import android.text.TextPaint
import android.graphics.pdf.PdfDocument
import android.net.Uri
import android.provider.MediaStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.Locale
import java.time.LocalDate
import java.time.format.DateTimeFormatter

private val MonthlyNavy = Color(0xFF101D3A)
private val MonthlyInk = Color(0xFF172B4A)
private val MonthlyGold = Color(0xFFD8B45A)
private val MonthlyMuted = Color(0xFFC2CEE0)

private data class MonthlyLineUi(
    val id: String, val order: Int, val name: String, val designation: String,
    val basic: Int, val grade: Int, val da: Int, val hra: Int, val ta: Int,
    val gross: Int, val gpf: Int, val ndst: Int, val dcps: Int, val pt: Int,
    val insurance: Int, val incomeTax: Int, val otherDeduction: Int,
    val otherAllowance: Int, val difference: Int, val deductions: Int, val net: Int,
    val salaryPayable: Boolean
)
private data class MonthlyInputUi(
    val gpf: Int, val ndst: Int, val incomeTax: Int, val groupInsurance: Int, val otherDeduction: Int,
    val otherAllowance: Int, val difference: Int, val salaryPayable: Boolean
)
private data class MonthlyPreviewUi(
    val lines: List<MonthlyLineUi>, val gross: Int, val deductions: Int,
    val net: Int, val rtgs: Int, val cheque: Int
)

@Composable
fun MonthlySalaryBillScreen(apiBase: String, token: String, onBack: () -> Unit, onOpenRates: () -> Unit) {
    var selectedYear by remember { mutableIntStateOf(LocalDate.now().year) }
    var selectedMonth by remember { mutableIntStateOf(LocalDate.now().monthValue) }
    var monthPickerOpen by remember { mutableStateOf(false) }
    val month = String.format(Locale.US, "%04d-%02d", selectedYear, selectedMonth)
    val monthLabel = LocalDate.of(selectedYear, selectedMonth, 1).format(DateTimeFormatter.ofPattern("MMM-yyyy", Locale.ENGLISH))
    var department by remember { mutableStateOf("PRIMARY") }
    var loading by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var savingEmployee by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var info by remember { mutableStateOf("महिना आणि विभाग निवडून Payroll Preview तयार करा.") }
    var preview by remember { mutableStateOf<MonthlyPreviewUi?>(null) }
    var draftId by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var pdfBusy by remember { mutableStateOf(false) }
    var pdfUri by remember { mutableStateOf<Uri?>(null) }

    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(11.dp)) {
        Text("Monthly Salary Bill", color = MonthlyGold, fontWeight = FontWeight.Bold, fontSize = 21.sp)
        Text("Central API आणि अधिकृत Shared Payroll Core द्वारे गणना.", color = MonthlyMuted, fontSize = 12.sp)
        OutlinedButton(
            onClick = { monthPickerOpen = true },
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White)
        ) {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.Start) {
                Text("वेतन महिना (MMM-YYYY)", color = MonthlyMuted, fontSize = 11.sp)
                Text(monthLabel, color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold)
            }
        }
        if (monthPickerOpen) {
            AlertDialog(
                onDismissRequest = { monthPickerOpen = false },
                containerColor = MonthlyInk,
                titleContentColor = MonthlyGold,
                textContentColor = MonthlyMuted,
                title = { Text("वेतन महिना निवडा") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            TextButton(onClick = { selectedYear = (selectedYear - 1).coerceAtLeast(2001) }, enabled = selectedYear > 2001) { Text("‹", color = MonthlyGold, fontSize = 24.sp) }
                            Text(selectedYear.toString(), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 20.sp)
                            TextButton(onClick = { selectedYear = (selectedYear + 1).coerceAtMost(2051) }, enabled = selectedYear < 2051) { Text("›", color = MonthlyGold, fontSize = 24.sp) }
                        }
                        LazyVerticalGrid(columns = GridCells.Fixed(3), modifier = Modifier.height(190.dp), verticalArrangement = Arrangement.spacedBy(6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            items(12) { index ->
                                val monthNumber = index + 1
                                val label = LocalDate.of(2000, monthNumber, 1).format(DateTimeFormatter.ofPattern("MMM", Locale.ENGLISH))
                                val chosen = selectedMonth == monthNumber
                                Button(
                                    onClick = { selectedMonth = monthNumber; monthPickerOpen = false; preview = null; draftId = ""; error = ""; info = "निवडलेला महिना: ${label}-${selectedYear}" },
                                    colors = ButtonDefaults.buttonColors(containerColor = if (chosen) MonthlyGold else MonthlyNavy, contentColor = if (chosen) MonthlyNavy else Color.White),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 8.dp)
                                ) { Text(label, fontWeight = FontWeight.Bold) }
                            }
                        }
                    }
                },
                confirmButton = { TextButton(onClick = { monthPickerOpen = false }) { Text("बंद करा", color = MonthlyGold) } }
            )
        }
        Text("विभाग", color = MonthlyMuted, fontWeight = FontWeight.SemiBold)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("PRIMARY" to "प्राथमिक", "SECONDARY" to "माध्यमिक").forEach { (code, label) ->
                Button(
                    onClick = { department = code; preview = null; draftId = ""; error = "" },
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (department == code) MonthlyGold else MonthlyInk,
                        contentColor = if (department == code) MonthlyNavy else Color.White
                    )
                ) { Text(label, fontWeight = FontWeight.Bold) }
            }
        }
        Button(
            onClick = {
                if (!month.matches(Regex("\\d{4}-(0[1-9]|1[0-2])"))) { error = "महिना YYYY-MM स्वरूपात भरा."; return@Button }
                loading = true; error = ""; preview = null; draftId = ""; info = "Payroll Preview मिळवत आहे..."
                scope.launch {
                    val result = withContext(Dispatchers.IO) { fetchMonthlyPreview(apiBase, token, month, department) }
                    loading = false
                    result.onSuccess { preview = it; info = "Preview तयार. कर्मचारीनिहाय तपशील तपासा." }
                        .onFailure { error = it.message ?: "Preview मिळवता आला नाही." }
                }
            },
            enabled = !loading && !saving, modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = MonthlyGold, contentColor = MonthlyNavy)
        ) { Text(if (loading) "Preview तयार होत आहे..." else "Payroll Preview तयार करा", fontWeight = FontWeight.Bold) }

        preview?.let { data ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                MonthlySummary("Gross", data.gross, Modifier.weight(1f))
                MonthlySummary("कपात", data.deductions, Modifier.weight(1f))
                MonthlySummary("Net Salary", data.net, Modifier.weight(1f))
            }
            Text("कर्मचारी तपशील (${data.lines.size})", color = MonthlyGold, fontWeight = FontWeight.Bold)
            LazyColumn(Modifier.fillMaxWidth().height(430.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                items(data.lines, key = { it.id }) { line ->
                    MonthlyEmployeeCard(line, saving = savingEmployee == line.id, onSave = { input ->
                        savingEmployee = line.id; error = ""; info = "${line.name} यांची मासिक नोंद जतन करत आहे..."
                        scope.launch {
                            val result = withContext(Dispatchers.IO) { saveMonthlyInput(apiBase, token, month, line.id, input) }
                            if (result.isSuccess) {
                                val refreshed = withContext(Dispatchers.IO) { fetchMonthlyPreview(apiBase, token, month, department) }
                                savingEmployee = ""
                                refreshed.onSuccess { preview = it; info = "${line.name} यांची नोंद जतन झाली आणि Preview अद्ययावत झाला." }
                                    .onFailure { error = "नोंद जतन झाली; Preview refresh अयशस्वी: ${it.message}" }
                            } else {
                                savingEmployee = ""
                                error = result.exceptionOrNull()?.message ?: "मासिक नोंद जतन करता आली नाही."
                            }
                        }
                    })
                }
            }
            Text("RTGS ₹${monthlyMoney(data.rtgs)} | Cheque/NDST ₹${monthlyMoney(data.cheque)}", color = MonthlyMuted, fontSize = 12.sp)
            Button(
                onClick = {
                    saving = true; error = ""; info = "Draft Bill जतन करत आहे..."
                    scope.launch {
                        val result = withContext(Dispatchers.IO) { createMonthlyDraft(apiBase, token, month, department) }
                        saving = false
                        result.onSuccess { draftId = it; info = "Draft Bill जतन झाला. Server Audit नोंद तयार झाली." }
                            .onFailure { error = it.message ?: "Draft जतन करता आला नाही." }
                    }
                },
                enabled = !saving && !loading && draftId.isBlank(), modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = MonthlyGold, contentColor = MonthlyNavy)
            ) { Text(if (saving) "Draft जतन होत आहे..." else if (draftId.isNotBlank()) "Draft जतन झाला" else "Draft Bill जतन करा", fontWeight = FontWeight.Bold) }
            if (draftId.isNotBlank()) {
                Text("Bill Run ID: $draftId", color = MonthlyMuted, fontSize = 10.sp)
                Button(onClick = {
                    pdfBusy = true; error = ""
                    scope.launch {
                        val result = withContext(Dispatchers.IO) { runCatching {
                            val snapshot = fetchMonthlyPdfData(apiBase, token, draftId)
                            createMonthlyBillPdf(context, snapshot)
                        } }
                        pdfBusy = false
                        result.onSuccess { pdfUri = it; info = "PDF Downloads/Salary Slip मध्ये जतन झाला." }
                            .onFailure { error = "PDF तयार करता आला नाही: " + (it.message ?: "त्रुटी") }
                    }
                }, enabled = !pdfBusy, modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = MonthlyGold, contentColor = MonthlyNavy)) {
                    Text(if (pdfBusy) "PDF तयार होत आहे..." else "PDF Report तयार करा", fontWeight = FontWeight.Bold)
                }
                pdfUri?.let { uri ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { context.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/pdf").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) }, modifier = Modifier.weight(1f)) { Text("PDF Preview") }
                        OutlinedButton(onClick = {
                            val send = Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            context.startActivity(Intent.createChooser(send, "PDF Share करा"))
                        }, modifier = Modifier.weight(1f)) { Text("Share PDF") }
                    }
                }
            }
        }
        if (error.isNotBlank()) {
            Text(error, color = Color(0xFFFF8A80), fontSize = 12.sp)
            if (error.contains("DA/HRA/TA") || error.contains("दर उपलब्ध नाहीत")) {
                Button(onClick = onOpenRates, modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = MonthlyGold, contentColor = MonthlyNavy)) {
                    Text("Pay Profile Setup मध्ये दर सेट करा", fontWeight = FontWeight.Bold)
                }
            }
        }
        Text(info, color = MonthlyMuted, fontSize = 12.sp)
        Button(onClick = onBack, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = MonthlyInk, contentColor = MonthlyGold)) {
            Text("मुख्य Dashboard")
        }
    }
}

@Composable
private fun MonthlyEmployeeCard(line: MonthlyLineUi, saving: Boolean, onSave: (MonthlyInputUi) -> Unit) {
    var expanded by remember(line.id) { mutableStateOf(false) }
    var gpf by remember(line.id) { mutableStateOf(line.gpf.toString()) }
    var ndst by remember(line.id) { mutableStateOf(line.ndst.toString()) }
    var incomeTax by remember(line.id) { mutableStateOf(line.incomeTax.toString()) }
    var groupInsurance by remember(line.id) { mutableStateOf(line.insurance.toString()) }
    var otherDeduction by remember(line.id) { mutableStateOf(line.otherDeduction.toString()) }
    var otherAllowance by remember(line.id) { mutableStateOf(line.otherAllowance.toString()) }
    var difference by remember(line.id) { mutableStateOf(line.difference.toString()) }
    var payable by remember(line.id) { mutableStateOf(line.salaryPayable) }
    Card(
        Modifier.fillMaxWidth().border(1.dp, MonthlyGold.copy(alpha = .6f), RoundedCornerShape(12.dp)),
        shape = RoundedCornerShape(12.dp), colors = CardDefaults.cardColors(containerColor = MonthlyInk)
    ) {
        Column(Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("${line.order}. ${line.name}", color = Color.White, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                Text("₹${monthlyMoney(line.net)}", color = MonthlyGold, fontWeight = FontWeight.ExtraBold)
            }
            Text(line.designation, color = MonthlyMuted, fontSize = 11.sp)
            Text("Basic ₹${monthlyMoney(line.basic)} | Grade Pay ₹${monthlyMoney(line.grade)}", color = MonthlyMuted, fontSize = 11.sp)
            Text("DA ₹${monthlyMoney(line.da)} | HRA ₹${monthlyMoney(line.hra)} | TA ₹${monthlyMoney(line.ta)}", color = MonthlyMuted, fontSize = 11.sp)
            Text("Gross ₹${monthlyMoney(line.gross)}", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
            Text("GPF ₹${monthlyMoney(line.gpf)} | NDST ₹${monthlyMoney(line.ndst)} | DCPS/NPS ₹${monthlyMoney(line.dcps)}", color = MonthlyMuted, fontSize = 11.sp)
            Text("PT ₹${monthlyMoney(line.pt)} | Group Insurance ₹${monthlyMoney(line.insurance)} | Income Tax ₹${monthlyMoney(line.incomeTax)}", color = MonthlyMuted, fontSize = 11.sp)
            Text("इतर कपात ₹${monthlyMoney(line.otherDeduction)} | इतर भत्ता ₹${monthlyMoney(line.otherAllowance)} | फरक ₹${monthlyMoney(line.difference)}", color = MonthlyMuted, fontSize = 11.sp)
            Text("एकूण कपात ₹${monthlyMoney(line.deductions)} | Net ₹${monthlyMoney(line.net)}", color = MonthlyGold, fontWeight = FontWeight.Bold, fontSize = 12.sp)
            TextButton(onClick = { expanded = !expanded }, enabled = !saving) {
                Text(if (expanded) "मासिक रक्कम बंद करा" else "मासिक रक्कम संपादित करा", color = MonthlyGold)
            }
            if (expanded) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MonthlyAmountField("GPF", gpf, { gpf = it }, Modifier.weight(1f))
                    MonthlyAmountField("NDST", ndst, { ndst = it }, Modifier.weight(1f))
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MonthlyAmountField("Income Tax", incomeTax, { incomeTax = it }, Modifier.weight(1f))
                    MonthlyAmountField("Group Insurance", groupInsurance, { groupInsurance = it }, Modifier.weight(1f))
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MonthlyAmountField("इतर कपात", otherDeduction, { otherDeduction = it }, Modifier.weight(1f))
                    MonthlyAmountField("इतर भत्ता", otherAllowance, { otherAllowance = it }, Modifier.weight(1f))
                    MonthlyAmountField("मंजूर फरक", difference, { difference = it }, Modifier.weight(1f))
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = payable, onCheckedChange = { payable = it }, enabled = !saving)
                    Text("या महिन्याचे वेतन देय", color = MonthlyMuted, fontSize = 12.sp)
                }
                Button(
                    onClick = {
                        val values = listOf(gpf, ndst, incomeTax, groupInsurance, otherDeduction, otherAllowance, difference)
                        if (values.any { it.toLongOrNull() == null || (it.toLongOrNull() ?: -1L) < 0L || (it.toLongOrNull() ?: Long.MAX_VALUE) > Int.MAX_VALUE }) return@Button
                        onSave(MonthlyInputUi(gpf.toInt(), ndst.toInt(), incomeTax.toInt(), groupInsurance.toInt(), otherDeduction.toInt(), otherAllowance.toInt(), difference.toInt(), payable))
                    },
                    enabled = !saving && listOf(gpf, ndst, incomeTax, groupInsurance, otherDeduction, otherAllowance, difference).all {
                        val n = it.toLongOrNull(); n != null && n >= 0 && n <= Int.MAX_VALUE
                    },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = MonthlyGold, contentColor = MonthlyNavy)
                ) { Text(if (saving) "जतन होत आहे..." else "नोंद जतन करा", fontWeight = FontWeight.Bold) }
            }
        }
    }
}

@Composable
private fun MonthlyAmountField(label: String, value: String, onValueChange: (String) -> Unit, modifier: Modifier = Modifier) {
    OutlinedTextField(
        value = value, onValueChange = { onValueChange(it.filter(Char::isDigit).take(9)) },
        modifier = modifier, label = { Text(label, fontSize = 11.sp) }, singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = Color.White, unfocusedTextColor = Color.White,
            focusedBorderColor = MonthlyGold, unfocusedBorderColor = MonthlyMuted,
            focusedLabelColor = MonthlyGold, unfocusedLabelColor = MonthlyMuted,
            cursorColor = MonthlyGold
        )
    )
}

@Composable
private fun MonthlySummary(label: String, amount: Int, modifier: Modifier = Modifier) {
    Card(modifier, shape = RoundedCornerShape(11.dp), colors = CardDefaults.cardColors(containerColor = MonthlyInk)) {
        Column(Modifier.fillMaxWidth().padding(7.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(label, color = MonthlyMuted, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
            Text("₹${monthlyMoney(amount)}", color = MonthlyGold, fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
        }
    }
}

private fun fetchMonthlyPreview(base: String, token: String, month: String, department: String): Result<MonthlyPreviewUi> = runCatching {
    require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
    val conn = URL(base.trim().trimEnd('/') + "/api/payroll/preview").openConnection() as HttpURLConnection
    conn.requestMethod = "POST"; conn.connectTimeout = 15000; conn.readTimeout = 30000; conn.doOutput = true
    conn.setRequestProperty("Authorization", "Bearer " + token)
    conn.setRequestProperty("Content-Type", "application/json"); conn.setRequestProperty("Accept", "application/json")
    try {
        val payload = JSONObject().put("salaryMonth", month).put("departmentCode", department)
        conn.outputStream.use { it.write(payload.toString().toByteArray(StandardCharsets.UTF_8)) }
        val code = conn.responseCode
        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
        val root = JSONObject(body)
        if (code !in 200..299) {
            val baseError = root.optString("error", "Payroll Preview HTTP $code")
            val missing = root.optJSONArray("missingEmployees")
            if (missing != null && missing.length() > 0) {
                val details = (0 until missing.length()).mapNotNull { index ->
                    val employee = missing.optJSONObject(index) ?: return@mapNotNull null
                    val name = employee.optString("name", "कर्मचारी")
                    val missingPay = employee.optBoolean("missingPay")
                    val missingPension = employee.optBoolean("missingPension")
                    val reason = listOfNotNull(
                        if (missingPay) "Pay History" else null,
                        if (missingPension) "Pension History" else null
                    ).joinToString(" + ")
                    "• $name — $reason"
                }.joinToString("\n")
                throw IllegalStateException("$baseError\n$details\nEmployee Profile मध्ये संबंधित History नोंदवा.")
            }
            throw IllegalStateException(baseError)
        }
        val data = root.optJSONObject("preview") ?: throw IllegalStateException("API Preview डेटा उपलब्ध नाही.")
        val totals = data.optJSONObject("totals") ?: JSONObject()
        val rows = data.optJSONArray("lines") ?: throw IllegalStateException("कर्मचारी यादी उपलब्ध नाही.")
        val lines = (0 until rows.length()).map { i ->
            val row = rows.getJSONObject(i)
            MonthlyLineUi(
                row.optString("employeeId"), row.optInt("employeeOrder"), row.optString("employeeNameMr"), row.optString("designationCode"),
                row.optInt("basicPay"), row.optInt("gradePay"), row.optInt("daAmount"), row.optInt("hraAmount"), row.optInt("taAmount"),
                row.optInt("grossAmount"), row.optInt("gpfAmount"), row.optInt("ndstAmount"), row.optInt("dcpsNpsAmount"), row.optInt("ptaxAmount"),
                row.optInt("groupInsuranceAmount"), row.optInt("incomeTaxAmount"), row.optInt("otherDeductionsAmount"),
                row.optInt("otherAllowancesAmount"), row.optInt("approvedDifferenceAmount"),
                row.optInt("totalDeductions"), row.optInt("netSalary"), row.optBoolean("salaryPayable", true)
            )
        }
        MonthlyPreviewUi(lines, totals.optInt("gross"), totals.optInt("deductions"), totals.optInt("net"), totals.optInt("rtgs"), totals.optInt("cheque"))
    } finally { conn.disconnect() }
}

private fun saveMonthlyInput(base: String, token: String, month: String, employeeId: String, input: MonthlyInputUi): Result<Unit> = runCatching {
    require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
    val conn = URL(base.trim().trimEnd('/') + "/api/payroll/inputs").openConnection() as HttpURLConnection
    conn.requestMethod = "POST"; conn.connectTimeout = 15000; conn.readTimeout = 30000; conn.doOutput = true
    conn.setRequestProperty("Authorization", "Bearer " + token)
    conn.setRequestProperty("Content-Type", "application/json"); conn.setRequestProperty("Accept", "application/json")
    try {
        val payload = JSONObject()
            .put("employeeId", employeeId).put("salaryMonth", month)
            .put("gpfAmount", input.gpf).put("ndstAmount", input.ndst)
            .put("incomeTaxAmount", input.incomeTax).put("groupInsuranceAmount", input.groupInsurance)
            .put("otherDeductionsAmount", input.otherDeduction)
            .put("otherAllowancesAmount", input.otherAllowance).put("approvedDifferenceAmount", input.difference)
            .put("salaryPayable", input.salaryPayable)
        conn.outputStream.use { it.write(payload.toString().toByteArray(StandardCharsets.UTF_8)) }
        val code = conn.responseCode
        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
        val root = JSONObject(body)
        if (code !in 200..299 || !root.optBoolean("saved")) throw IllegalStateException(root.optString("error", "Monthly input save HTTP $code"))
    } finally { conn.disconnect() }
}


private data class MonthlyPdfSnapshot(val bill: JSONObject, val lines: org.json.JSONArray, val roleSummaries: org.json.JSONArray)
private fun fetchMonthlyPdfData(base: String, token: String, billId: String): MonthlyPdfSnapshot {
    require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
    val conn = URL(base.trim().trimEnd('/') + "/api/payroll/bills/" + billId + "/pdf-data").openConnection() as HttpURLConnection
    conn.requestMethod = "GET"; conn.connectTimeout = 15000; conn.readTimeout = 45000
    conn.setRequestProperty("Authorization", "Bearer " + token)
    try {
        val code = conn.responseCode
        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
        if (code !in 200..299) throw IllegalStateException(JSONObject(body).optString("error", "PDF data HTTP " + code))
        val root = JSONObject(body)
        val lines = root.getJSONArray("lines")
        require(lines.length() in 1..23) { "दोन पानांच्या PDF साठी कर्मचारी संख्या 1 ते 23 असावी." }
        return MonthlyPdfSnapshot(root.getJSONObject("bill"), lines, root.optJSONArray("roleSummaries") ?: org.json.JSONArray())
    } finally { conn.disconnect() }
}
private fun createMonthlyBillPdf(context: android.content.Context, data: MonthlyPdfSnapshot): Uri {
    val doc = PdfDocument()
    val bill = data.bill
    val monthRaw = bill.optString("salary_month")
    val parts = monthRaw.split("-")
    require(parts.size == 2) { "वेतन महिना चुकीचा आहे." }
    val year = parts[0].toInt()
    val monthNo = parts[1].toInt()
    require(monthNo in 1..12)
    val months = listOf("जानेवारी","फेब्रुवारी","मार्च","एप्रिल","मे","जून","जुलै","ऑगस्ट","सप्टेंबर","ऑक्टोबर","नोव्हेंबर","डिसेंबर")
    val monthLabel = months[monthNo - 1] + " " + year
    val fy = if (monthNo >= 4) year.toString() + "–" + (year + 1).toString().takeLast(2) else (year - 1).toString() + "–" + year.toString().takeLast(2)
    val primary = bill.optString("department_code") == "PRIMARY"
    val school = if (primary) "श्रीभिमाशंकर प्राथमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक" else "श्रीभिमाशंकर माध्यमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक"
    val rows = (0 until data.lines.length()).map { data.lines.getJSONObject(it) }.sortedBy { it.optInt("employeeOrder") }
    require(rows.isNotEmpty() && rows.size <= 23) { "दोन पानांच्या PDF मध्ये कर्मचारी संख्या बसत नाही." }
    val ink = android.graphics.Color.rgb(23,32,51)
    val border = android.graphics.Color.rgb(100,116,139)
    val headFill = android.graphics.Color.rgb(241,245,249)
    val totalFill = android.graphics.Color.rgb(226,235,247)
    fun paint(size: Float, bold: Boolean = false, color: Int = ink) = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = size; typeface = if (bold) Typeface.create("sans-serif",Typeface.BOLD) else Typeface.create("sans-serif",Typeface.NORMAL); this.color = color }
    fun money(n: Long) = "₹ " + String.format(Locale("en","IN"),"%,d",n)
    fun amount(r: JSONObject, key: String) = money(r.optLong(key))
    fun sum(key: String) = rows.sumOf { it.optLong(key) }
    fun cell(c: android.graphics.Canvas, value: String, x: Float, y: Float, w: Float, h: Float, size: Float, bold: Boolean = false, align: Paint.Align = Paint.Align.LEFT, fill: Int? = null) {
        if (fill != null) c.drawRect(x,y,x+w,y+h,paint(size,false,fill))
        val edge = paint(.4f,false,border).apply { style = Paint.Style.STROKE; strokeWidth = .4f }; c.drawRect(x,y,x+w,y+h,edge)
        val tp = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textSize = size; typeface = if (bold) Typeface.create("sans-serif",Typeface.BOLD) else Typeface.create("sans-serif",Typeface.NORMAL); color = ink }
        val safe = value.trim().let { if (it.isEmpty() || it.equals("null",true)) "—" else it }
        val alignment = when(align) { Paint.Align.CENTER -> Layout.Alignment.ALIGN_CENTER; Paint.Align.RIGHT -> Layout.Alignment.ALIGN_OPPOSITE; else -> Layout.Alignment.ALIGN_NORMAL }
        val layout = StaticLayout.Builder.obtain(safe,0,safe.length,tp,maxOf(1,(w-6).toInt())).setAlignment(alignment).setIncludePad(false).setMaxLines(1).setEllipsize(TextUtils.TruncateAt.END).build()
        c.save(); c.translate(x+3,y+maxOf(0f,(h-layout.height)/2f)); layout.draw(c); c.restore()
    }
    fun table(c: android.graphics.Canvas, rows2: List<List<String>>, widths: FloatArray, x0: Float, y0: Float, rh: Float, fs: Float, total: Boolean = false) {
        rows2.forEachIndexed { ri,row -> var x=x0; row.forEachIndexed { ci,v -> val isHead=ri==0; val isTotal=total && ri==rows2.lastIndex; val align=if(isHead) Paint.Align.CENTER else if(ci<=1) Paint.Align.LEFT else Paint.Align.RIGHT; cell(c,v,x,y0+ri*rh,widths[ci],rh,fs,isHead||isTotal,align,if(isHead) headFill else if(isTotal) totalFill else null); x+=widths[ci] } }
    }
    fun header(c: android.graphics.Canvas, page: Int) {
        val center=Paint.Align.CENTER
        val p=paint(11f,true);p.textAlign=center;c.drawText("मासिक पगार पत्रक",421f,20f,p)
        val p2=paint(8.5f,true);p2.textAlign=center;c.drawText(school,421f,39f,p2)
        val p3=paint(7.2f,true);p3.textAlign=center;c.drawText("माहे "+monthLabel+" · आर्थिक वर्ष "+fy,421f,55f,p3)
        cell(c,"Page "+page,768f,7f,50f,16f,6.5f,false,center,headFill)
        c.drawLine(24f,72f,818f,72f,paint(.5f,false,border).apply{strokeWidth=.5f})
    }
    try {
        val p1=doc.startPage(PdfDocument.PageInfo.Builder(842,595,1).create()); val c1=p1.canvas; header(c1,1)
        val sh=listOf("अ.क्र.","कर्मचारी नाव","बँक खाते क्रमांक","हुद्दा","मूळ वेतन","ग्रेड पे","महागाई भत्ता","घरभाडे","वाहन भत्ता","फरक","एकूण वेतन")
        val sw=floatArrayOf(24f,150f,100f,70f,64f,50f,70f,55f,55f,50f,106f)
        val sr=mutableListOf(sh)
        rows.forEachIndexed { i,r -> sr.add(listOf((i+1).toString(),r.optString("employeeNameMr"),r.optString("bankAccountNumber").takeUnless { it.isBlank() || it.equals("null",true) } ?: "—",r.optString("designation"),amount(r,"basicPay"),amount(r,"gradePay"),amount(r,"daAmount"),amount(r,"hraAmount"),amount(r,"taAmount"),amount(r,"approvedDifferenceAmount"),amount(r,"grossAmount"))) }
        sr.add(listOf("","एकूण वेतन","","",money(sum("basicPay")),money(sum("gradePay")),money(sum("daAmount")),money(sum("hraAmount")),money(sum("taAmount")),money(sum("approvedDifferenceAmount")),money(sum("grossAmount"))))
        val rh=minOf(13f,maxOf(9f,330f/sr.size)); table(c1,sr,sw,24f,76f,rh,5.7f,true)
        val bottom=76f+rh*sr.size; if(bottom>410f) throw IllegalStateException("Page 1 तक्ता दोन पानांत बसत नाही.")
        val t1=paint(7f,true);c1.drawText("किर्द खतावणी तपशील — Part 1 : पदनिहाय वेतन",24f,bottom+17f,t1)
        c1.drawText("किर्द खतावणी तपशील — Part 2 : कपात व खात्यावर जमा",424f,bottom+17f,t1)
        val left=mutableListOf(listOf("पदनाम","कर्मचारी संख्या","एकूण वेतन रक्कम"))
        for (i in 0 until data.roleSummaries.length()) {
            val role=data.roleSummaries.getJSONObject(i)
            left.add(listOf(role.optString("role_group_label_mr"),role.optInt("employee_count").toString(),money(role.optLong("gross_total"))))
        }
        left.add(listOf("एकूण",rows.size.toString(),money(sum("grossAmount"))))
        table(c1,left,floatArrayOf(100f,82f,190f),24f,bottom+25f,12f,5.8f,true)
        val dk=listOf("GPF" to "gpfAmount","DCPS/NPS" to "dcpsNpsAmount","NDST" to "ndstAmount","P. Tax" to "ptaxAmount","Income Tax" to "incomeTaxAmount","इतर कपात" to "otherDeductionsAmount","एकूण कपात" to "totalDeductions","खात्यावर जमा" to "netSalary")
        val right=mutableListOf(listOf("तपशील","एकूण रक्कम")); dk.forEach{(label,key)->right.add(listOf(label,money(sum(key))))}; right.add(listOf("एकूण (कपात + जमा)",money(sum("totalDeductions")+sum("netSalary"))))
        table(c1,right,floatArrayOf(185f,185f),424f,bottom+25f,12f,5.8f,true)
        c1.drawText("©Balvant Dabhade™",668f,580f,paint(6.5f)); doc.finishPage(p1)
        val p2=doc.startPage(PdfDocument.PageInfo.Builder(842,595,2).create()); val c2=p2.canvas; header(c2,2)
        val dh=listOf("GPF Ac.No.","कर्मचारी नाव","GPF Amount","NDST","DCPS/NPS","P.Tax","Inc.Tax","इतर","एकूण कपात","Net Salary","RTGS","CHEQUE")
        val dw=floatArrayOf(65f,132f,65f,55f,62f,48f,50f,48f,70f,68f,65f,66f)
        val dr=mutableListOf(dh)
        rows.forEach { r ->
            val dcps=if(r.optLong("dcpsNpsAmount")==0L) "—" else amount(r,"dcpsNpsAmount")
            val other=money(r.optLong("otherDeductionsAmount")+r.optLong("groupInsuranceAmount"))
            val gpfNo=r.optString("gpfAccountNumber").takeUnless { it.isBlank() || it.equals("null",true) } ?: "—"
            val employeeName=r.optString("employeeNameMr").takeUnless { it.isBlank() || it.equals("null",true) } ?: "नाव उपलब्ध नाही"
            dr.add(listOf(gpfNo,employeeName,amount(r,"gpfAmount"),amount(r,"ndstAmount"),dcps,amount(r,"ptaxAmount"),amount(r,"incomeTaxAmount"),other,amount(r,"totalDeductions"),amount(r,"netSalary"),amount(r,"rtgsAmount"),amount(r,"chequeAmount")))
        }
        val p2rh=minOf(14f,maxOf(9f,365f/dr.size))
        table(c2,dr,dw,24f,76f,p2rh,5.5f,false)
        val total=listOf("एकूण","",money(sum("gpfAmount")),money(sum("ndstAmount")),if(sum("dcpsNpsAmount")==0L)"—" else money(sum("dcpsNpsAmount")),money(sum("ptaxAmount")),money(sum("incomeTaxAmount")),money(sum("otherDeductionsAmount")+rows.sumOf{it.optLong("groupInsuranceAmount")}),money(sum("totalDeductions")),money(sum("netSalary")),money(sum("rtgsAmount")),money(sum("chequeAmount")))
        table(c2,listOf(total),dw,24f,76f+p2rh*dr.size,15f,5.5f,true)
        c2.drawText("टीप :",24f,maxOf(390f,76f+p2rh*dr.size+42f),paint(7f,true)); c2.drawText("©Balvant Dabhade™",668f,580f,paint(6.5f)); doc.finishPage(p2)
        val name="Salary_Bill_"+monthRaw+"_"+(if(primary)"Primary" else "Secondary")+".pdf"
        val values=ContentValues().apply{put(MediaStore.Downloads.DISPLAY_NAME,name);put(MediaStore.Downloads.MIME_TYPE,"application/pdf");put(MediaStore.Downloads.RELATIVE_PATH,android.os.Environment.DIRECTORY_DOWNLOADS+"/Salary Slip")}
        val uri=context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values)?:throw IllegalStateException("Downloads मध्ये PDF जतन करता आला नाही.")
        try { context.contentResolver.openOutputStream(uri)?.use{doc.writeTo(it)}?:throw IllegalStateException("PDF लिहिता आला नाही.") } catch(e:Exception){context.contentResolver.delete(uri,null,null);throw e}
        return uri
    } finally { doc.close() }
}
private fun createMonthlyDraft(base: String, token: String, month: String, department: String): Result<String> = runCatching {
    require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
    val conn = URL(base.trim().trimEnd('/') + "/api/payroll/drafts").openConnection() as HttpURLConnection
    conn.requestMethod = "POST"; conn.connectTimeout = 15000; conn.readTimeout = 45000; conn.doOutput = true
    conn.setRequestProperty("Authorization", "Bearer " + token)
    conn.setRequestProperty("Content-Type", "application/json"); conn.setRequestProperty("Accept", "application/json")
    try {
        val payload = JSONObject().put("salaryMonth", month).put("departmentCode", department)
        conn.outputStream.use { it.write(payload.toString().toByteArray(StandardCharsets.UTF_8)) }
        val code = conn.responseCode
        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
        val root = JSONObject(body)
        if (code !in 200..299 || !root.optBoolean("created")) throw IllegalStateException(root.optString("error", "Draft save HTTP $code"))
        root.optString("billRunId").takeIf { it.isNotBlank() } ?: throw IllegalStateException("Draft ID मिळाला नाही.")
    } finally { conn.disconnect() }
}

private fun monthlyMoney(value: Int): String = String.format(Locale("en", "IN"), "%,d", value)
