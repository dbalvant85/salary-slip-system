package edu.shripurwade.salaryslip

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.ui.platform.LocalContext
import android.net.Uri
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserFactory
import java.util.zip.ZipInputStream
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets

private val BulkNavy = Color(0xFF101D3A)
private val BulkGold = Color(0xFFD8B45A)
private val BulkMuted = Color(0xFFC2CEE0)

@Composable
fun BulkPayPensionPreviewScreen(apiBase: String, token: String, onBack: () -> Unit) {
    var effectiveFrom by remember { mutableStateOf("2026-07-01") }
    var csv by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var summary by remember { mutableStateOf<JSONObject?>(null) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var selectedFile by remember { mutableStateOf("") }
    var showCommitConfirm by remember { mutableStateOf(false) }
    var commitResult by remember { mutableStateOf<JSONObject?>(null) }
    val excelPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris: List<Uri> ->
        if (uris.isNotEmpty()) {
            loading = true; error = ""; summary = null
            scope.launch {
                val imported = withContext(Dispatchers.IO) {
                    runCatching {
                        val tables = uris.map { uri ->
                            context.contentResolver.openInputStream(uri)?.use { parseXlsxTable(it) }
                                ?: error("निवडलेली Excel फाईल उघडता आली नाही.")
                        }
                        buildSmartBulkImport(tables)
                    }
                }
                loading = false
                imported.onSuccess { result ->
                    csv = result.first
                    selectedFile = "Smart Import: ${uris.size} फाईल • ${result.second} कर्मचारी • Columns आपोआप जुळवले"
                }.onFailure { error = it.message ?: "Excel फाईल वाचता आली नाही." }
            }
        }
    }

    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("BULK HISTORY SETUP", color = BulkGold, fontSize = 10.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.5.sp)
        Text("Pay & Pension History", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold)
        Text("23 कर्मचाऱ्यांसाठी एकत्रित तपासणी • Preview only", color = BulkMuted, fontSize = 12.sp)
        OutlinedTextField(value = effectiveFrom, onValueChange = { effectiveFrom = it; summary = null }, modifier = Modifier.fillMaxWidth(), label = { Text("Effective From (YYYY-MM-DD)") }, singleLine = true)
        Text("एक किंवा दोन Excel फाईल्स निवडा. Columns App आपोआप ओळखेल.", color = BulkMuted, fontSize = 12.sp)
        Button(onClick = { excelPicker.launch(arrayOf("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) }, enabled = !loading, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = BulkGold, contentColor = BulkNavy)) { Text(if (loading) "Excel वाचत आहे..." else "एक / दोन Excel फाईल्स निवडा", fontWeight = FontWeight.Bold) }
        if (selectedFile.isNotBlank()) Text(selectedFile, color = Color(0xFF7BE0B0), fontSize = 12.sp)
        Text("Header किंवा Column चा क्रम वेगळा असला तरी चालेल. App ओळखण्याचा प्रयत्न करेल:", color = BulkMuted, fontSize = 12.sp)
        Text("Sevarth ID • Basic Pay • Grade Pay • Pay Commission • Pension Scheme • GPF Account", color = BulkGold, fontSize = 11.sp)
        OutlinedTextField(
            value = csv, onValueChange = { csv = it; summary = null },
            modifier = Modifier.fillMaxWidth().heightIn(min = 180.dp),
            label = { Text("Import केलेला डेटा / CSV") },
            placeholder = { Text("IS... किंवा Sevarth ID,7TH_CPC,29100,0,S-..., ...") },
            minLines = 8
        )
        Button(
            onClick = {
                error = ""; summary = null
                val parsed = parseBulkCsv(csv)
                if (parsed.isFailure) { error = parsed.exceptionOrNull()?.message ?: "CSV वाचता आला नाही."; return@Button }
                loading = true
                scope.launch {
                    val result = withContext(Dispatchers.IO) { requestBulkPreview(apiBase, token, effectiveFrom, parsed.getOrThrow()) }
                    loading = false
                    result.onSuccess { summary = it }.onFailure { error = it.message ?: "Preview अयशस्वी." }
                }
            },
            enabled = !loading && csv.isNotBlank() && effectiveFrom.matches(Regex("\\d{4}-\\d{2}-\\d{2}")),
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = BulkGold, contentColor = BulkNavy)
        ) { Text(if (loading) "Validation सुरू..." else "Preview & Validate", fontWeight = FontWeight.Bold) }
        summary?.let { data ->
            Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = Color(0xFF1B3153)), shape = RoundedCornerShape(16.dp)) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("PREVIEW RESULT", color = BulkGold, fontWeight = FontWeight.Bold)
                    Text("एकूण: ${data.optInt("totalRows")}  •  वैध: ${data.optInt("validRows")}  •  त्रुटी: ${data.optInt("invalidRows")}", color = Color.White, fontWeight = FontWeight.Bold)
                    Text(if (data.optBoolean("canCommit")) "सर्व नोंदी वैध — पण अजून कोणतीही नोंद सेव्ह केलेली नाही." else "त्रुटी / Conflict असलेल्या नोंदी दुरुस्त करा.", color = if (data.optBoolean("canCommit")) Color(0xFF7BE0B0) else Color(0xFFFFC078), fontSize = 12.sp)
                    val rows = data.optJSONArray("rows") ?: JSONArray()
                    val importedRows = parseBulkCsv(csv).getOrNull() ?: JSONArray()
                    val importedById = (0 until importedRows.length()).associateBy { importedRows.optJSONObject(it)?.optString("sevarthId").orEmpty() }
                    for (i in 0 until rows.length()) {
                        val row = rows.optJSONObject(i) ?: continue
                        val emp = row.optJSONObject("employee")
                        val issues = row.optJSONArray("errors") ?: JSONArray()
                        Column(Modifier.fillMaxWidth().background(BulkNavy, RoundedCornerShape(10.dp)).padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("${row.optInt("rowNumber")}. ${emp?.optString("name")?.takeIf { it.isNotBlank() } ?: row.optString("sevarthId")}", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            val pay = row.optJSONObject("pay")
                            val pension = row.optJSONObject("pension")
                            fun historyLabel(status: String): String = when (status) {
                                "MISSING" -> "नवीन नोंद आवश्यक"
                                "EXISTS" -> "आधीची नोंद उपलब्ध"
                                "CONFLICT" -> "Effective Date Conflict"
                                else -> "स्थिती उपलब्ध नाही"
                            }
                            val imported = importedById[row.optString("sevarthId")]?.let { importedRows.optJSONObject(it) }
                            Text("Basic Pay: ₹${imported?.optInt("basicPay", 0) ?: 0} • Grade Pay: ₹${imported?.optInt("gradePay", 0) ?: 0}", color = BulkMuted, fontSize = 11.sp)
                            Text("Pay Level: ${imported?.optString("payLevel").orEmpty()} • Commission: ${imported?.optString("payCommission").orEmpty()}", color = BulkMuted, fontSize = 11.sp)
                            Text("Pension Scheme: ${imported?.optString("pensionType").orEmpty()}", color = BulkMuted, fontSize = 11.sp)
                            Text("Pay History: ${historyLabel(pay?.optString("status").orEmpty())}", color = BulkMuted, fontSize = 11.sp)
                            Text("Pension History: ${historyLabel(pension?.optString("status").orEmpty())}", color = BulkMuted, fontSize = 11.sp)
                            if (issues.length() == 0) Text("✓ माहितीची प्राथमिक तपासणी वैध", color = Color(0xFF7BE0B0), fontSize = 11.sp)
                            else for (j in 0 until issues.length()) Text("• ${issues.optString(j)}", color = Color(0xFFFF9A91), fontSize = 11.sp)
                        }
                    }
                    Text("Database write: ${if (data.optBoolean("wroteToDatabase")) "YES" else "NO"}", color = BulkGold, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    if (data.optBoolean("canCommit") && !data.optBoolean("wroteToDatabase")) {
                        Button(onClick = { showCommitConfirm = true }, enabled = !loading, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF7BE0B0), contentColor = BulkNavy)) { Text("23 कर्मचाऱ्यांचे History Save करा", fontWeight = FontWeight.Bold) }
                    }
                    commitResult?.let { saved ->
                        Text("Save Result: ${saved.optInt("employeeCount")} कर्मचारी • Pay: ${saved.optInt("payInserted")} • Pension: ${saved.optInt("pensionInserted")}", color = Color(0xFF7BE0B0), fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
        if (showCommitConfirm) {
            Native3DConfirmDialog(
                title = "Pay & Pension History सेव्ह करायचे?",
                message = "तपासलेला ${summary?.optInt("validRows") ?: 0} कर्मचाऱ्यांचा डेटा Live Database मध्ये सेव्ह होईल. आधीच्या किंवा पुढील तारखेच्या नोंदी overwrite केल्या जाणार नाहीत. ही कृती Audit History मध्ये नोंदवली जाईल.",
                icon = "💾",
                confirmLabel = "होय, Save करा",
                cancelLabel = "रद्द करा",
                confirmEnabled = !loading,
                onDismiss = { if (!loading) showCommitConfirm = false },
                onConfirm = {
                    showCommitConfirm = false
                    val parsed = parseBulkCsv(csv)
                    if (parsed.isFailure) {
                        error = parsed.exceptionOrNull()?.message ?: "डेटा वाचता आला नाही."
                    } else {
                        loading = true; error = ""; commitResult = null
                        scope.launch {
                            val result = withContext(Dispatchers.IO) { requestBulkCommit(apiBase, token, effectiveFrom, parsed.getOrThrow(), "Administrator-approved bulk Pay and Pension History import") }
                            loading = false
                            result.onSuccess { commitResult = it; summary = null }.onFailure { error = it.message ?: "Bulk Save अयशस्वी. Preview पुन्हा करा." }
                        }
                    }
                }
            )
        }
    if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A80), fontSize = 12.sp)
        OutlinedButton(onClick = onBack, modifier = Modifier.fillMaxWidth()) { Text("मागे जा", color = BulkGold) }
    }
}


private data class XlsxTable(val headers: List<String>, val rows: List<List<String>>)

private fun parseXlsxTable(input: java.io.InputStream): XlsxTable {
    val entries = mutableMapOf<String, ByteArray>()
    ZipInputStream(input).use { zip ->
        while (true) {
            val entry = zip.nextEntry ?: break
            if (!entry.isDirectory && (entry.name == "xl/sharedStrings.xml" || entry.name.matches(Regex("xl/worksheets/sheet\\d+\\.xml")))) {
                val out = java.io.ByteArrayOutputStream()
                zip.copyTo(out)
                entries[entry.name] = out.toByteArray()
            }
            zip.closeEntry()
        }
    }
    val sheetBytes = entries["xl/worksheets/sheet1.xml"] ?: error("Excel मधील पहिली worksheet सापडली नाही.")
    val shared = entries["xl/sharedStrings.xml"]?.let { parseXlsxSharedStrings(it) } ?: emptyList()
    val parser = XmlPullParserFactory.newInstance().newPullParser()
    parser.setInput(java.io.ByteArrayInputStream(sheetBytes), "UTF-8")
    val rows = mutableListOf<List<String>>()
    var currentRow: MutableMap<Int, String>? = null
    var cellIndex = -1
    var cellType = ""
    var value = StringBuilder()
    var inValue = false
    var inInlineText = false
    var event = parser.eventType
    while (event != XmlPullParser.END_DOCUMENT) {
        when (event) {
            XmlPullParser.START_TAG -> when (parser.name) {
                "row" -> currentRow = mutableMapOf()
                "c" -> {
                    val ref = parser.getAttributeValue(null, "r").orEmpty()
                    cellIndex = ref.takeWhile { it.isLetter() }.fold(0) { acc, ch -> acc * 26 + (ch.uppercaseChar() - 'A' + 1) } - 1
                    cellType = parser.getAttributeValue(null, "t").orEmpty()
                    value = StringBuilder()
                }
                "v" -> inValue = true
                "t" -> if (cellType == "inlineStr") inInlineText = true
            }
            XmlPullParser.TEXT -> if (inValue || inInlineText) value.append(parser.text)
            XmlPullParser.END_TAG -> when (parser.name) {
                "v" -> inValue = false
                "t" -> inInlineText = false
                "c" -> {
                    val raw = value.toString()
                    val resolved = if (cellType == "s") shared.getOrNull(raw.toIntOrNull() ?: -1).orEmpty() else raw
                    if (cellIndex >= 0) currentRow?.set(cellIndex, resolved)
                }
                "row" -> {
                    val row = currentRow ?: mutableMapOf()
                    val last = row.keys.maxOrNull() ?: -1
                    rows.add((0..last).map { row[it].orEmpty() })
                    currentRow = null
                }
            }
        }
        event = parser.next()
    }
    require(rows.size >= 2) { "Excel मध्ये Header आणि कर्मचारी नोंदी आवश्यक आहेत." }
    return XlsxTable(rows.first().map { it.trim().removePrefix("\uFEFF") }, rows.drop(1).filter { row -> row.any(String::isNotBlank) })
}

private fun normalizeBulkHeader(value: String): String =
    value.lowercase().replace(Regex("[^a-z0-9]"), "")

private fun buildSmartBulkImport(tables: List<XlsxTable>): Pair<String, Int> {
    val required = listOf("sevarthId","payCommission","basicPay","gradePay","payLevel","payScale","pensionType","gpfAccount","dcpsAccount","pran")
    val aliases = mapOf(
        "sevarthId" to setOf("sevarthid","sevarth","employee code","employeecode","employeeid"),
        "payCommission" to setOf("paycommission","commission","paycommissiontype"),
        "basicPay" to setOf("basicpay","basic","currentbasic"),
        "gradePay" to setOf("gradepay","grade"),
        "payLevel" to setOf("paylevel","level"),
        "payScale" to setOf("payscale","scale"),
        "pensionType" to setOf("pensiontype","pensionscheme","scheme","gpfdcps","gpfdcpsnps"),
        "gpfAccount" to setOf("gpfaccount","gpfaccountnumber","gpfno","gpfnumber"),
        "dcpsAccount" to setOf("dcpsaccount","dcpspran","dcpsnumber"),
        "pran" to setOf("pran","prannumber")
    )
    fun fieldIndex(headers: List<String>, field: String): Int {
        val normalized = headers.map(::normalizeBulkHeader)
        val candidates = aliases[field].orEmpty().map(::normalizeBulkHeader)
        return normalized.indexOfFirst { it in candidates }
    }
    val employees = linkedMapOf<String, MutableMap<String, String>>()
    tables.forEach { table ->
        val indexes = required.associateWith { fieldIndex(table.headers, it) }
        val idIndex = indexes["sevarthId"] ?: -1
        require(idIndex >= 0) { "एका Excel मध्ये Sevarth ID / Employee Code column सापडला नाही." }
        val normalizedHeaders = table.headers.map(::normalizeBulkHeader)
        val isPayMaster = "paylevel" in normalizedHeaders && "payscale" in normalizedHeaders
        val isPensionMaster = normalizedHeaders.any { it in setOf("pensionscheme","pensiontype") } &&
            normalizedHeaders.any { it in setOf("gpfaccount","gpfaccountnumber","gpfno","gpfnumber") }
        table.rows.forEach rowLoop@ { row ->
            val id = row.getOrNull(idIndex).orEmpty().trim().uppercase()
            if (id.isBlank()) return@rowLoop
            val target = employees.getOrPut(id) { mutableMapOf() }
            val payFields = setOf("payCommission","basicPay","gradePay","payLevel","payScale")
            val pensionFields = setOf("pensionType","gpfAccount","dcpsAccount","pran")
            indexes.forEach { (field, index) ->
                if (index >= 0 && ((isPayMaster && field in payFields) || (isPensionMaster && field in pensionFields) ||
                    (!isPayMaster && !isPensionMaster && field !in payFields))) {
                    val value = row.getOrNull(index).orEmpty().trim()
                    if (value.isNotBlank()) target[field] = value
                }
            }
        }
    }
    require(employees.isNotEmpty()) { "Excel मधून कर्मचारी Sevarth ID वाचता आले नाहीत." }
    val csv = mutableListOf(required.joinToString(","))
    employees.forEach { (id, values) ->
        val scheme = values["pensionType"].orEmpty().uppercase()
        if (scheme == "DCPS" && values["dcpsAccount"].isNullOrBlank()) values["dcpsAccount"] = id
        if (scheme == "DCPS" && values["pran"].isNullOrBlank()) values["pran"] = id
        val row = listOf(
            id, values["payCommission"].orEmpty().ifBlank { "7TH_CPC" },
            values["basicPay"].orEmpty(), values["gradePay"].orEmpty().ifBlank { "0" },
            values["payLevel"].orEmpty(), values["payScale"].orEmpty(), scheme,
            values["gpfAccount"].orEmpty(), values["dcpsAccount"].orEmpty(), values["pran"].orEmpty()
        )
        csv.add(row.joinToString(",") { it.replace(",", " ") })
    }
    return csv.joinToString("\n") to employees.size
}

private fun parseXlsxSharedStrings(bytes: ByteArray): List<String> {
    val factory = XmlPullParserFactory.newInstance()
    factory.isNamespaceAware = true
    val parser = factory.newPullParser()
    parser.setInput(java.io.ByteArrayInputStream(bytes), "UTF-8")
    val values = mutableListOf<String>()
    var current = StringBuilder()
    var inItem = false
    var inText = false
    var event = parser.eventType
    while (event != XmlPullParser.END_DOCUMENT) {
        when (event) {
            XmlPullParser.START_TAG -> when (parser.name) {
                "si" -> { current = StringBuilder(); inItem = true }
                "t" -> if (inItem) inText = true
            }
            XmlPullParser.TEXT -> if (inText) current.append(parser.text)
            XmlPullParser.END_TAG -> when (parser.name) {
                "t" -> inText = false
                "si" -> { values.add(current.toString()); inItem = false }
            }
        }
        event = parser.next()
    }
    return values
}

private fun parseBulkCsv(source: String): Result<JSONArray> = runCatching {
    val lines = source.lineSequence().map { it.trim() }.filter { it.isNotBlank() }.toList()
    require(lines.size >= 2) { "Header आणि किमान एक कर्मचारी row आवश्यक आहे." }
    val headers = lines.first().split(',').map { it.trim().removePrefix("\uFEFF") }
    val required = listOf("sevarthId","payCommission","basicPay","gradePay","payLevel","payScale","pensionType","gpfAccount","dcpsAccount","pran")
    require(headers == required) { "CSV Header अचूक दिलेल्या क्रमाने असावा." }
    val result = JSONArray()
    lines.drop(1).forEachIndexed { index, line ->
        val cells = line.split(',')
        require(cells.size == required.size) { "CSV row ${index + 2}: 10 columns अपेक्षित आहेत." }
        val values = required.indices.associate { required[it] to cells[it].trim().trim('"') }
        val basic = values["basicPay"]!!.toIntOrNull() ?: error("Row ${index + 2}: Basic Pay पूर्णांक असावा.")
        val grade = values["gradePay"]!!.ifBlank { "0" }.toIntOrNull() ?: error("Row ${index + 2}: Grade Pay पूर्णांक असावा.")
        result.put(JSONObject()
            .put("sevarthId", values["sevarthId"])
            .put("payCommission", values["payCommission"])
            .put("basicPay", basic).put("gradePay", grade)
            .put("payLevel", values["payLevel"]).put("payScale", values["payScale"])
            .put("pensionType", values["pensionType"])
            .put("gpfAccount", values["gpfAccount"]).put("dcpsAccount", values["dcpsAccount"]).put("pran", values["pran"]))
    }
    result
}

private fun requestBulkPreview(base: String, token: String, effectiveFrom: String, rows: JSONArray): Result<JSONObject> = runCatching {
    require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
    val conn = URL(base.trim().trimEnd('/') + "/api/employees/history/bulk-preview").openConnection() as HttpURLConnection
    conn.requestMethod = "POST"; conn.connectTimeout = 15000; conn.readTimeout = 60000; conn.doOutput = true
    conn.setRequestProperty("Authorization", "Bearer " + token)
    conn.setRequestProperty("Content-Type", "application/json")
    conn.outputStream.use { it.write(JSONObject().put("effectiveFrom", effectiveFrom).put("rows", rows).toString().toByteArray(StandardCharsets.UTF_8)) }
    try {
        val code = conn.responseCode
        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
        val json = JSONObject(body)
        if (code !in 200..299 || !json.optBoolean("previewOnly") || json.optBoolean("wroteToDatabase")) throw IllegalStateException(json.optString("error", "Preview API HTTP $code"))
        json
    } finally { conn.disconnect() }
}


private fun requestBulkCommit(base: String, token: String, effectiveFrom: String, rows: JSONArray, reason: String): Result<JSONObject> = runCatching {
    require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
    val conn = URL(base.trim().trimEnd('/') + "/api/employees/history/bulk-commit").openConnection() as HttpURLConnection
    conn.requestMethod = "POST"; conn.connectTimeout = 15000; conn.readTimeout = 60000; conn.doOutput = true
    conn.setRequestProperty("Authorization", "Bearer " + token)
    conn.setRequestProperty("Content-Type", "application/json")
    conn.outputStream.use { it.write(JSONObject().put("confirm", true).put("reason", reason).put("effectiveFrom", effectiveFrom).put("rows", rows).toString().toByteArray(StandardCharsets.UTF_8)) }
    try {
        val code = conn.responseCode
        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
        val json = JSONObject(body)
        if (code !in 200..299 || !json.optBoolean("saved") || !json.optBoolean("wroteToDatabase")) throw IllegalStateException(json.optString("error", "Bulk Commit API HTTP $code"))
        json
    } finally { conn.disconnect() }
}
