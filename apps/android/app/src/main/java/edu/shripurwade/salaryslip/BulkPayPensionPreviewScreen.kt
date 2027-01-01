package edu.shripurwade.salaryslip

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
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

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("BULK HISTORY SETUP", color = BulkGold, fontSize = 10.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.5.sp)
        Text("Pay & Pension History", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold)
        Text("23 कर्मचाऱ्यांसाठी एकत्रित तपासणी • Preview only", color = BulkMuted, fontSize = 12.sp)
        OutlinedTextField(value = effectiveFrom, onValueChange = { effectiveFrom = it; summary = null }, modifier = Modifier.fillMaxWidth(), label = { Text("Effective From (YYYY-MM-DD)") }, singleLine = true)
        Text("CSV डेटा येथे paste करा. Excel मधून Save As → CSV UTF-8 निवडा. Header क्रम:", color = BulkMuted, fontSize = 12.sp)
        Text("sevarthId,payCommission,basicPay,gradePay,payLevel,payScale,pensionType,gpfAccount,dcpsAccount,pran", color = BulkGold, fontSize = 11.sp)
        OutlinedTextField(
            value = csv, onValueChange = { csv = it; summary = null },
            modifier = Modifier.fillMaxWidth().heightIn(min = 180.dp),
            label = { Text("CSV Rows") },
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
                    for (i in 0 until rows.length()) {
                        val row = rows.optJSONObject(i) ?: continue
                        val emp = row.optJSONObject("employee")
                        val issues = row.optJSONArray("errors") ?: JSONArray()
                        Column(Modifier.fillMaxWidth().background(BulkNavy, RoundedCornerShape(10.dp)).padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("${row.optInt("rowNumber")}. ${emp?.optString("name")?.takeIf { it.isNotBlank() } ?: row.optString("sevarthId")}", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            Text("Pay: ${row.optJSONObject("pay")?.optString("basicPay")} • Pension: ${row.optJSONObject("pension")?.optString("pensionType")}", color = BulkMuted, fontSize = 11.sp)
                            if (issues.length() == 0) Text("✓ वैध", color = Color(0xFF7BE0B0), fontSize = 11.sp)
                            else for (j in 0 until issues.length()) Text("• ${issues.optString(j)}", color = Color(0xFFFF9A91), fontSize = 11.sp)
                        }
                    }
                    Text("Database write: ${if (data.optBoolean("wroteToDatabase")) "YES" else "NO"}", color = BulkGold, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                }
            }
        }
        if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A80), fontSize = 12.sp)
        OutlinedButton(onClick = onBack, modifier = Modifier.fillMaxWidth()) { Text("मागे जा", color = BulkGold) }
    }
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
