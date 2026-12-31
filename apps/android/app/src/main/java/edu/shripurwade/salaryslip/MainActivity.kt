package edu.shripurwade.salaryslip

import android.os.Bundle
import android.content.Intent
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import android.util.Base64

private val Navy = Color(0xFF101D3A)
private val Gold = Color(0xFFD8B45A)
private val Ink = Color(0xFF17233F)
private val Muted = Color(0xFF9AA8C2)

class MainActivity : ComponentActivity() {
    private val prefs by lazy { getSharedPreferences("salary_slip_secure_prefs", MODE_PRIVATE) }
    private val tokenVault by lazy { TokenVault() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val savedToken = runCatching { tokenVault.read(prefs.getString("session_token", null)) }.getOrNull()
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                primary = Gold, background = Navy, surface = Ink,
                onPrimary = Navy, onBackground = Color.White, onSurface = Color.White
            )) {
                var apiBase by remember { mutableStateOf(prefs.getString("api_base_url", "") ?: "") }
                var pin by remember { mutableStateOf("") }
                var confirmPin by remember { mutableStateOf("") }
                var setupToken by remember { mutableStateOf("") }
                var setupMode by remember { mutableStateOf(savedToken == null) }
                var token by remember { mutableStateOf(savedToken) }
                var busy by remember { mutableStateOf(false) }
                var activeScreen by remember { mutableStateOf("home") }
                var employeeListText by remember { mutableStateOf("कर्मचारी यादी पाहण्यासाठी Refresh दाबा.") }
                var message by remember { mutableStateOf(if (savedToken != null) "या डिव्हाइसवर encrypted session token उपलब्ध आहे. API वापरताना session validity तपासली जाईल." else "Administrator PIN वापरून लॉगिन करा.") }

                Surface(Modifier.fillMaxSize(), color = Navy) {
                    Column(
                        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        Spacer(Modifier.height(8.dp))
                        Text("SALARY SLIP", color = Gold, fontSize = 13.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                        Text(if (token == null) "Administrator Login" else if (activeScreen == "backup") "Secure Backup" else "Salary Slip Dashboard", color = Color.White, fontSize = 27.sp, fontWeight = FontWeight.Bold)
                        Text("शाळा वेतन प्रणाली • सुरक्षित बॅकअप", color = Muted, fontSize = 14.sp)

                        Card(
                            Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(20.dp),
                            colors = CardDefaults.cardColors(containerColor = Ink)
                        ) {
                            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text(if (token == null) "Administrator Login" else "Administrator Session", color = Gold, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                                OutlinedTextField(
                                    value = apiBase,
                                    onValueChange = { apiBase = it },
                                    modifier = Modifier.fillMaxWidth(),
                                    label = { Text("API Server URL") },
                                    placeholder = { Text("https://your-api.example.com") },
                                    singleLine = true
                                )
                                Text("तुमच्या deployed API चा HTTPS URL द्या. URL या डिव्हाइसवरच साठवला जाईल.", color = Muted, fontSize = 11.sp)
                                if (token == null) {
                                    if (setupMode) {
                                        OutlinedTextField(value = setupToken, onValueChange = { setupToken = it },
                                            modifier = Modifier.fillMaxWidth(), label = { Text("One-time Setup Token") },
                                            singleLine = true, visualTransformation = PasswordVisualTransformation())
                                    }
                                    OutlinedTextField(
                                        value = pin,
                                        onValueChange = { if (it.length <= 12 && it.all(Char::isDigit)) pin = it },
                                        modifier = Modifier.fillMaxWidth(),
                                        label = { Text("Administrator PIN") },
                                        singleLine = true,
                                        visualTransformation = PasswordVisualTransformation(),
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword)
                                    )
                                    if (setupMode) {
                                        OutlinedTextField(value = confirmPin, onValueChange = { if (it.length <= 12 && it.all(Char::isDigit)) confirmPin = it },
                                            modifier = Modifier.fillMaxWidth(), label = { Text("Confirm Administrator PIN") },
                                            singleLine = true, visualTransformation = PasswordVisualTransformation(),
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword))
                                    }
                                    Button(
                                        onClick = {
                                            busy = true
                                            lifecycleScope.launch {
                                                if (setupMode) {
                                                    val setupResult = withContext(Dispatchers.IO) { setupAdministrator(apiBase, setupToken, pin) }
                                                    if (setupResult.isFailure) {
                                                        busy = false
                                                        message = setupResult.exceptionOrNull()?.message ?: "Administrator setup अयशस्वी."
                                                    } else {
                                                        setupToken = ""
                                                        confirmPin = ""
                                                        setupMode = false
                                                        val loginResult = withContext(Dispatchers.IO) { login(apiBase, pin) }
                                                        busy = false
                                                        loginResult.onSuccess { session ->
                                                            prefs.edit().putString("api_base_url", apiBase.trim().trimEnd('/')).apply()
                                                            runCatching { tokenVault.write(session.first) }.onSuccess {
                                                                prefs.edit().putString("session_token", tokenVault.readEncoded()).apply()
                                                                token = session.first; pin = ""
                                                                message = "Administrator setup आणि login यशस्वी. Session expiry: ${session.second}"
                                                            }.onFailure { message = "Setup पूर्ण; session सुरक्षित साठवता आले नाही: ${it.message}" }
                                                        }.onFailure { pin = ""; message = "SETUP SUCCESSFUL: Server ने PIN setup स्वीकारले. पण login तपासणी अयशस्वी झाली: ${it.message}. आता /api/auth/status तपासणी आवश्यक आहे." }
                                                    }
                                                } else {
                                                    message = "लॉगिन तपासत आहे..."
                                                    val result = withContext(Dispatchers.IO) { login(apiBase, pin) }
                                                    busy = false
                                                    result.onSuccess { session ->
                                                        prefs.edit().putString("api_base_url", apiBase.trim().trimEnd('/')).apply()
                                                        runCatching { tokenVault.write(session.first) }.onSuccess {
                                                            prefs.edit().putString("session_token", tokenVault.readEncoded()).apply()
                                                            token = session.first; pin = ""
                                                            message = "लॉगिन यशस्वी. Session expiry: ${session.second}"
                                                        }.onFailure { message = "Session सुरक्षित साठवता आले नाही: ${it.message}" }
                                                    }.onFailure { message = it.message ?: "लॉगिन अयशस्वी." }
                                                }
                                            }
                                        },
                                        enabled = !busy && apiBase.startsWith("https://") && pin.length in 6..12 && (!setupMode || (setupToken.isNotBlank() && confirmPin == pin)),
                                        modifier = Modifier.fillMaxWidth(),
                                        colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)
                                    ) { Text(if (busy) "कृपया थांबा..." else if (setupMode) "Create Administrator PIN" else "Secure Login", fontWeight = FontWeight.Bold) }
                                    TextButton(onClick = { setupMode = !setupMode; pin = ""; confirmPin = ""; setupToken = ""; message = if (setupMode) "पहिल्यांदा Administrator PIN तयार करा." else "Administrator PIN वापरून लॉगिन करा." }, enabled = !busy) {
                                        Text(if (setupMode) "आधीच PIN सेट केला आहे? Login" else "पहिल्यांदा Setup करा", color = Gold)
                                    }
                                    if (message.isNotBlank()) {
                                        Text(
                                            message,
                                            color = if (message.contains("अयशस्वी") || message.contains("failed", ignoreCase = true) || message.contains("ERROR") || message.contains("HTTP")) Color(0xFFFF8A80) else Muted,
                                            fontSize = 12.sp
                                        )
                                    }
                                } else {
                                    if (activeScreen == "home") {
                                        Text("मुख्य विभाग", color = Gold, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                                        Text("वेतन प्रणालीतील विभाग निवडा.", color = Muted, fontSize = 13.sp)
                                        Button(onClick = { activeScreen = "employees"; employeeListText = "Refresh दाबून कर्मचारी यादी मिळवा." }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)) { Text("कर्मचारी मास्टर", fontWeight = FontWeight.Bold) }
                                        Button(onClick = { activeScreen = "pay" }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("Pay Profile Setup") }
                                        Button(onClick = { activeScreen = "monthly" }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("Monthly Salary Bill") }
                                        Button(onClick = { activeScreen = "difference" }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("Difference Bill") }
                                        Button(onClick = { activeScreen = "reports" }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("Reports & PDF") }
                                        Button(onClick = { activeScreen = "backup" }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("Backup & Security") }
                                        Text("कर्मचारी मास्टर API जोडणी पुढील स्क्रीनमध्ये उपलब्ध आहे. इतर मॉड्यूल्स टप्प्याटप्प्याने जोडले जातील.", color = Muted, fontSize = 12.sp)
                                    } else if (activeScreen == "employees") {
                                        Text("कर्मचारी मास्टर", color = Gold, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                                        Text(employeeListText, color = Color.White, fontSize = 13.sp)
                                        Button(onClick = { activeScreen = "home" }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("मुख्य Dashboard") }
                                    } else if (activeScreen != "backup") {
                                        Text(when(activeScreen) { "pay" -> "Pay Profile Setup"; "monthly" -> "Monthly Salary Bill"; "difference" -> "Difference Bill"; else -> "Reports & PDF" }, color = Gold, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                                        Text("हे मॉड्यूल पुढील विकास टप्प्यात विद्यमान API आणि Payroll Core शी जोडले जाईल.", color = Muted, fontSize = 13.sp)
                                        Button(onClick = { activeScreen = "home" }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)) { Text("मुख्य Dashboard") }
                                    } else if (activeScreen == "backup") {
                                    Text("Backup & Security", color = Gold, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                                    Button(onClick = { activeScreen = "home" }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("मुख्य Dashboard") }
                                                                        Button(
                                                                            onClick = {
                                                                                busy = true
                                                                                lifecycleScope.launch {
                                                                                    val result = withContext(Dispatchers.IO) { startGoogleDriveOAuth(apiBase, token!!) }
                                                                                    busy = false
                                                                                    result.onSuccess { authorizationUrl ->
                                                                                        startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(authorizationUrl)))
                                                                                        message = "Google account निवडून Drive access परवानगी द्या. पूर्ण झाल्यावर App मध्ये परत या."
                                                                                    }.onFailure { message = it.message ?: "Google Drive authorization सुरू करता आले नाही." }
                                                                                }
                                                                            },
                                                                            enabled = !busy,
                                                                            modifier = Modifier.fillMaxWidth(),
                                                                            colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)
                                                                        ) { Text(if (busy) "कृपया थांबा..." else "Google खाते निवडा • Connect Drive", fontWeight = FontWeight.Bold) }
                                                                        Text("STEP 1 — आधी Google Drive खाते जोडा", color = Gold, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                                                        Text("Google चा account chooser उघडेल. येथे योग्य Gmail निवडा आणि Drive access परवानगी द्या.", color = Muted, fontSize = 12.sp)
                                                                        Button(
                                                                            onClick = {
                                                                                busy = true
                                                                                message = "Google Drive जोडणी तपासत आहे..."
                                                                                lifecycleScope.launch {
                                                                                    val result = withContext(Dispatchers.IO) { testGoogleDrive(apiBase, token!!) }
                                                                                    busy = false
                                                                                    result.onSuccess { message = it }.onFailure { message = it.message ?: "Google Drive तपासणी अयशस्वी." }
                                                                                }
                                                                            },
                                                                            enabled = !busy,
                                                                            modifier = Modifier.fillMaxWidth(),
                                                                            colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)
                                                                        ) { Text(if (busy) "कृपया थांबा..." else "Test Google Drive Connection", fontWeight = FontWeight.Bold) }
                                                                        Button(
                                                                            onClick = {
                                                                                busy = true
                                                                                message = "Encrypted test backup Drive वर upload आणि verify करत आहे..."
                                                                                lifecycleScope.launch {
                                                                                    val result = withContext(Dispatchers.IO) { uploadAndVerifyDriveTest(apiBase, token!!) }
                                                                                    busy = false
                                                                                    result.onSuccess { message = it }.onFailure { message = it.message ?: "Encrypted Drive test अयशस्वी." }
                                                                                }
                                                                            },
                                                                            enabled = !busy,
                                                                            modifier = Modifier.fillMaxWidth(),
                                                                            colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)
                                                                        ) { Text(if (busy) "कृपया थांबा..." else "Encrypted Test Backup Upload + Verify", fontWeight = FontWeight.Bold) }
                                                                        Button(
                                                                            onClick = {
                                                                                busy = true
                                                                                message = "D1 Database मधील सर्व Tables आणि Records मोजत आहे..."
                                                                                lifecycleScope.launch {
                                                                                    val result = withContext(Dispatchers.IO) { inspectDatabaseManifest(apiBase, token!!) }
                                                                                    busy = false
                                                                                    result.onSuccess { message = it }.onFailure { message = it.message ?: "Database audit अयशस्वी." }
                                                                                }
                                                                            },
                                                                            enabled = !busy,
                                                                            modifier = Modifier.fillMaxWidth(),
                                                                            colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)
                                                                        ) { Text(if (busy) "तपासणी सुरू..." else "Database Tables & Records तपासा", fontWeight = FontWeight.Bold) }
                                                                        Button(
                                                                            onClick = {
                                                                                busy = true
                                                                                message = "पूर्ण Salary Slip डेटाबेस encrypted करून Google Drive वर backup करत आहे..."
                                                                                lifecycleScope.launch {
                                                                                    val result = withContext(Dispatchers.IO) { createFullDatabaseBackup(apiBase, token!!) }
                                                                                    busy = false
                                                                                    result.onSuccess { message = it }.onFailure { message = it.message ?: "Full database backup अयशस्वी." }
                                                                                }
                                                                            },
                                                                            enabled = !busy,
                                                                            modifier = Modifier.fillMaxWidth(),
                                                                            colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)
                                                                        ) { Text(if (busy) "Backup तयार होत आहे..." else "पूर्ण Database Backup Now", fontWeight = FontWeight.Bold) }
                                                                        Button(
                                                                            onClick = {
                                                                                busy = true
                                                                                lifecycleScope.launch {
                                                                                    val result = withContext(Dispatchers.IO) { logout(apiBase, token!!) }
                                                                                    tokenVault.clear()
                                                                                    prefs.edit().remove("session_token").apply()
                                                                                    token = null
                                                                                    busy = false
                                                                                    message = if (result.isSuccess) "Logout यशस्वी." else "स्थानिक session हटवले. Server logout प्रतिसाद मिळाला नाही."
                                                                                }
                                                                            },
                                                                            enabled = !busy,
                                                                            modifier = Modifier.fillMaxWidth(),
                                                                            colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)
                                                                        ) { Text("Logout", fontWeight = FontWeight.Bold) }
                                }
                            }
                        }
                        Text(message, color = Muted, fontSize = 12.sp)
                        Text("Google Drive OAuth connection आणि encrypted backup status येथे दाखवला जाईल.", color = Muted, fontSize = 12.sp)
                        Spacer(Modifier.weight(1f))
                        Text("Package ID: edu.shripurwade.salaryslip", color = Muted, fontSize = 11.sp)
                        Text("PIN किंवा session token logs/GitHub मध्ये साठवले जात नाहीत.", color = Muted, fontSize = 11.sp)
                    }
                }
            }
        }
    }

    private fun setupAdministrator(base: String, setupToken: String, pin: String): Result<Unit> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        require(setupToken.isNotBlank()) { "One-time Setup Token भरा." }
        require(pin.matches(Regex("^\\d{6,12}$"))) { "PIN 6–12 अंकांचा असावा." }
        val conn = (URL(base.trim().trimEnd('/') + "/api/auth/setup").openConnection() as HttpURLConnection)
        conn.requestMethod = "POST"; conn.connectTimeout = 15000; conn.readTimeout = 15000; conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(JSONObject().put("setupToken", setupToken).put("pin", pin).toString().toByteArray(StandardCharsets.UTF_8)) }
        try {
            val code = conn.responseCode
            val body = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.use { it.readText() } ?: "(server returned an empty response)"
            if (code !in 200..299) {
                val responseJson = runCatching { JSONObject(body) }.getOrNull()
                val serverMessage = responseJson?.optString("error")?.takeIf { it.isNotBlank() } ?: body.take(300)
                val serverDetail = responseJson?.optString("detail")?.takeIf { it.isNotBlank() }
                val diagnostic = if (serverDetail != null) "$serverMessage\nDatabase detail: $serverDetail" else serverMessage
                throw IllegalStateException("SETUP ERROR — HTTP $code: $diagnostic")
            }
            val json = JSONObject(body)
            if (json.optBoolean("configured") != true) {
                throw IllegalStateException("SETUP ERROR — HTTP $code: Server response did not confirm administrator creation. Response: ${body.take(500)}")
            }
        } finally {
            conn.disconnect()
        }
    }

    private fun login(base: String, pin: String): Result<Pair<String, String>> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        val conn = (URL(base.trim().trimEnd('/') + "/api/auth/login").openConnection() as HttpURLConnection)
        conn.requestMethod = "POST"
        conn.connectTimeout = 15000
        conn.readTimeout = 15000
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(JSONObject().put("pin", pin).toString().toByteArray(StandardCharsets.UTF_8)) }
        val code = conn.responseCode
        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
        conn.disconnect()
        val json = JSONObject(body)
        if (code !in 200..299) throw IllegalStateException("LOGIN ERROR — HTTP $code: ${json.optString("error", body.take(300))}")
        val accessToken = json.getString("token")
        accessToken to json.optString("expiresAt", "unknown")
    }

    private fun inspectDatabaseManifest(base: String, token: String): Result<String> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        val conn=(URL(base.trim().trimEnd('/')+"/api/backup/full/manifest").openConnection() as HttpURLConnection)
        conn.requestMethod="GET"
        conn.connectTimeout=15000
        conn.readTimeout=60000
        conn.setRequestProperty("Authorization","Bearer "+token)
        try {
            val code=conn.responseCode
            val body=(if(code in 200..299)conn.inputStream else conn.errorStream)?.bufferedReader()?.use{it.readText()}?:"{}"
            val json=JSONObject(body)
            if(code !in 200..299 || !json.optBoolean("ok")) throw IllegalStateException("DATABASE AUDIT — HTTP $code: "+json.optString("error",body.take(300))+if(json.optString("detail").isNotBlank())"\\nDETAIL: "+json.optString("detail").take(250) else "")
            val rows=json.optJSONArray("tables") ?: org.json.JSONArray()
            val lines=mutableListOf<String>()
            for(i in 0 until rows.length()){
                val row=rows.getJSONObject(i)
                lines.add(row.optString("name")+" : "+row.optInt("records")+" records"+if(row.optBoolean("includedInBackup"))" ✓ backup" else " ⚠ backup मध्ये नाही")
            }
            "Database Audit यशस्वी\nTables: ${json.optInt("tableCount")} • Total Records: ${json.optInt("recordCount")}\nBackup Tables: ${json.optInt("backupTableCount")} • Backup Records: ${json.optInt("backupRecordCount")}\n\n"+lines.joinToString("\n")
        } finally { conn.disconnect() }
    }

    private fun createFullDatabaseBackup(base: String, token: String): Result<String> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        val conn=(URL(base.trim().trimEnd('/')+"/api/backup/full/create").openConnection() as HttpURLConnection)
        conn.requestMethod="POST"
        conn.connectTimeout=20000
        conn.readTimeout=120000
        conn.doOutput=true
        conn.setRequestProperty("Authorization","Bearer "+token)
        conn.setRequestProperty("Content-Type","application/json")
        conn.outputStream.use { it.write(JSONObject().put("backupKind","DAILY").toString().toByteArray(StandardCharsets.UTF_8)) }
        try {
            val code=conn.responseCode
            val body=(if(code in 200..299)conn.inputStream else conn.errorStream)?.bufferedReader()?.use{it.readText()}?:"{}"
            val json=JSONObject(body)
            if(code !in 200..299 || !json.optBoolean("created") || !json.optBoolean("verified")) {
                val stage=json.optString("stage","unknown")
                val detail=json.optString("detail","")
                val error=json.optString("error","Full database backup failed.")
                throw IllegalStateException("BACKUP ERROR — HTTP $code [$stage]: $error"+if(detail.isNotBlank())"\n$detail" else "")
            }
            "पूर्ण Database Backup यशस्वी!\nफाईल: ${json.optString("fileName")}\nTables: ${json.optInt("tableCount")} • Records: ${json.optInt("recordCount")}\nUpload + Download + Decryption Verification: SUCCESS"
        } finally { conn.disconnect() }
    }

    private fun startGoogleDriveOAuth(base: String, token: String): Result<String> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        val conn=(URL(base.trim().trimEnd('/')+"/api/backup/drive/oauth/start").openConnection() as HttpURLConnection)
        conn.requestMethod="POST"
        conn.connectTimeout=15000
        conn.readTimeout=20000
        conn.doOutput=true
        conn.setRequestProperty("Authorization","Bearer "+token)
        conn.setRequestProperty("Content-Type","application/json")
        conn.outputStream.use { it.write("{}".toByteArray(StandardCharsets.UTF_8)) }
        try {
            val code=conn.responseCode
            val body=(if(code in 200..299)conn.inputStream else conn.errorStream)?.bufferedReader()?.use{it.readText()}?:"{}"
            val json=JSONObject(body)
            if(code !in 200..299)throw IllegalStateException(json.optString("error","Google OAuth start failed."))
            json.getString("authorizationUrl")
        } finally { conn.disconnect() }
    }

    private fun testGoogleDrive(base: String, token: String): Result<String> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        val conn = (URL(base.trim().trimEnd('/') + "/api/backup/drive/test").openConnection() as HttpURLConnection)
        conn.requestMethod = "POST"
        conn.connectTimeout = 15000
        conn.readTimeout = 20000
        conn.doOutput = true
        conn.setRequestProperty("Authorization", "Bearer $token")
        conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write("{}".toByteArray(StandardCharsets.UTF_8)) }
        try {
            val code = conn.responseCode
            val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
            val json = JSONObject(body)
            if (code !in 200..299 || !json.optBoolean("connected")) {
                val detail = json.optString("detail").takeIf { it.isNotBlank() }
                throw IllegalStateException(json.optString("error", "Google Drive connection failed.") + (detail?.let { "\n$it" } ?: ""))
            }
            "Google Drive connection यशस्वी. Account: " + json.optString("accountEmail", "verified")
        } finally {
            conn.disconnect()
        }
    }

    private fun uploadAndVerifyDriveTest(base: String, token: String): Result<String> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        val conn = (URL(base.trim().trimEnd('/') + "/api/backup/drive/test-upload").openConnection() as HttpURLConnection)
        conn.requestMethod = "POST"
        conn.connectTimeout = 20000
        conn.readTimeout = 60000
        conn.doOutput = true
        conn.setRequestProperty("Authorization", "Bearer $token")
        conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write("{}".toByteArray(StandardCharsets.UTF_8)) }
        try {
            val code = conn.responseCode
            val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
            val json = JSONObject(body)
            if (code !in 200..299 || !json.optBoolean("uploaded") || !json.optBoolean("verified")) {
                val detail = json.optString("detail").takeIf { it.isNotBlank() }
                throw IllegalStateException(json.optString("error", "Encrypted Drive test failed.") + (detail?.let { "\n$it" } ?: ""))
            }
            "Encrypted test backup Upload + Download + Decryption verification यशस्वी. Account: " +
                json.optString("accountEmail", "Google Drive") +  "\nFile: " + json.optString("fileName", "verified test file")
        } finally {
            conn.disconnect()
        }
    }

    private fun logout(base: String, token: String): Result<Unit> = runCatching {
        if (!base.startsWith("https://")) throw IllegalStateException("HTTPS API URL आवश्यक आहे.")
        val conn = (URL(base.trim().trimEnd('/') + "/api/auth/logout").openConnection() as HttpURLConnection)
        conn.requestMethod = "POST"
        conn.connectTimeout = 10000
        conn.readTimeout = 10000
        conn.setRequestProperty("Authorization", "Bearer $token")
        conn.setRequestProperty("Content-Type", "application/json")
        val code = conn.responseCode
        conn.disconnect()
        if (code !in 200..299) throw IllegalStateException("Server logout failed (HTTP $code)")
    }
}

private class TokenVault {
    private val alias = "salary_slip_session_aes_gcm"
    private var lastEncoded: String? = null

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }

    fun write(token: String) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val encrypted = cipher.doFinal(token.toByteArray(StandardCharsets.UTF_8))
        lastEncoded = Base64.encodeToString(cipher.iv + encrypted, Base64.NO_WRAP)
    }

    fun read(encoded: String?): String? {
        if (encoded.isNullOrBlank()) return null
        val bytes = Base64.decode(encoded, Base64.NO_WRAP)
        require(bytes.size > 12) { "Invalid encrypted session" }
        val iv = bytes.copyOfRange(0, 12)
        val ciphertext = bytes.copyOfRange(12, bytes.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
        return String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8)
    }

    fun readEncoded(): String = requireNotNull(lastEncoded)
    fun clear() { lastEncoded = null }
}
