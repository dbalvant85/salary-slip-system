package edu.shripurwade.salaryslip

import android.os.Bundle
import android.content.Intent
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.ui.platform.LocalContext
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
private val Muted = Color(0xFFC2CEE0)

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
                var showExitConfirmation by remember { mutableStateOf(false) }
                var employees by remember { mutableStateOf<List<EmployeeRecord>>(emptyList()) }
                var employeeLoading by remember { mutableStateOf(false) }
                var employeeError by remember { mutableStateOf("") }
                var employeeQuery by remember { mutableStateOf("") }
                var employeeDepartment by remember { mutableStateOf("ALL") }
                var employeeStatus by remember { mutableStateOf("ACTIVE") }
                var employeeClassFilter by remember { mutableStateOf("ALL") }
                var employeeDesignationFilter by remember { mutableStateOf("ALL") }
                var selectedEmployeeProfile by remember { mutableStateOf<JSONObject?>(null) }
                var profileLoading by remember { mutableStateOf(false) }
                var profileError by remember { mutableStateOf("") }
                var employeeSaving by remember { mutableStateOf(false) }
                var employeeFormError by remember { mutableStateOf("") }
                var message by remember { mutableStateOf(if (savedToken != null) "या डिव्हाइसवर encrypted session token उपलब्ध आहे. API वापरताना session validity तपासली जाईल." else "Administrator PIN वापरून लॉगिन करा.") }

                LaunchedEffect(token, apiBase) {
                    val activeToken = token
                    if (activeToken != null && apiBase.startsWith("https://") && employees.isEmpty() && !employeeLoading) {
                        employeeLoading = true
                        val result = withContext(Dispatchers.IO) { fetchEmployees(apiBase, activeToken, "ACTIVE") }
                        employeeLoading = false
                        result.onSuccess { employees = it; employeeError = "" }
                            .onFailure { employeeError = it.message ?: "Dashboard कर्मचारी संख्या मिळाली नाही." }
                    }
                }

                BackHandler(enabled = token != null) {
                    when (activeScreen) {
                        "employee-edit", "employee-history-add", "employee-lifecycle" -> activeScreen = "employee-profile"
                        "employee-profile", "employee-add" -> activeScreen = "employees"
                        "home" -> showExitConfirmation = true
                        else -> activeScreen = "home"
                    }
                }

                val screenScrollState = remember(activeScreen) { androidx.compose.foundation.ScrollState(0) }
                Surface(Modifier.fillMaxSize(), color = Navy) {
                    Column(
                        Modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        Spacer(Modifier.height(8.dp))
                        Text("SALARY SLIP", color = Gold, fontSize = 13.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                        Text(if (token == null) "Secure Backup" else if (activeScreen == "backup") "Secure Backup" else "Salary Slip Dashboard", color = Color.White, fontSize = 29.sp, fontWeight = FontWeight.Bold)
                        Text(if (token == null || activeScreen == "backup") "शाळा वेतन प्रणाली • सुरक्षित बॅकअप" else "शाळा वेतन व्यवस्थापन प्रणाली", color = Muted, fontSize = 14.sp)

                        Card(
                            Modifier.fillMaxWidth().weight(1f),
                            shape = RoundedCornerShape(20.dp),
                            colors = CardDefaults.cardColors(containerColor = Ink)
                        ) {
                            Column(Modifier.fillMaxWidth().verticalScroll(screenScrollState).padding(start = 16.dp, top = 16.dp, end = 16.dp, bottom = 30.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                if (token == null) {
                                    Text("Administrator Login", color = Gold, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                                    OutlinedTextField(
                                        value = apiBase,
                                        onValueChange = { apiBase = it },
                                        modifier = Modifier.fillMaxWidth(),
                                        label = { Text("API Server URL") },
                                        placeholder = { Text("https://your-api.example.com") },
                                        singleLine = true
                                    )
                                    Text("तुमच्या deployed API चा HTTPS URL द्या. URL या डिव्हाइसवरच साठवला जाईल.", color = Muted, fontSize = 11.sp)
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
                                        DashboardHome(
                                            totalEmployees = employees.size,
                                            primaryEmployees = employees.count { it.departmentCode == "PRIMARY" },
                                            secondaryEmployees = employees.count { it.departmentCode == "SECONDARY" },
                                            onEmployees = {
                                                activeScreen = "employees"
                                                employeeLoading = true
                                                lifecycleScope.launch {
                                                    val result = withContext(Dispatchers.IO) { fetchEmployees(apiBase, token!!, employeeStatus) }
                                                    employeeLoading = false
                                                    result.onSuccess { employees = it; employeeError = "" }
                                                        .onFailure { failure ->
                                                            val detail = failure.message ?: "कर्मचारी यादी मिळाली नाही."
                                                            if (detail.contains("HTTP 401") || detail.contains("Session expired", ignoreCase = true) || detail.contains("invalid", ignoreCase = true)) {
                                                                tokenVault.clear()
                                                                prefs.edit().remove("session_token").apply()
                                                                token = null
                                                                setupMode = false
                                                                activeScreen = "home"
                                                                employees = emptyList()
                                                                employeeError = ""
                                                                message = "Session कालबाह्य झाले आहे. कृपया Administrator PIN ने पुन्हा Login करा."
                                                            } else employeeError = detail
                                                        }
                                                }
                                            },
                                            onSalary = { activeScreen = "monthly" },
                                            onDifference = { activeScreen = "difference" },
                                            onPay = { activeScreen = "pay" },
                                            onBulkHistory = { activeScreen = "bulk-history" },
                                            onReports = { activeScreen = "reports" },
                                            onBackup = { activeScreen = "backup" },
                                            onNewBill = { activeScreen = "monthly" },
                                            onHistory = { activeScreen = "reports" },
                                            onAddEmployee = { activeScreen = "employees" }
                                        )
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
                                    } else if (activeScreen == "pay") {
                                        PayProfileSetupScreen(apiBase = apiBase, token = token!!, onBack = { activeScreen = "home" })
                                    } else if (activeScreen == "employees") {
                                        EmployeeMasterScreen(
                                            employees = employees, loading = employeeLoading, error = employeeError,
                                            query = employeeQuery, onQueryChange = { employeeQuery = it },
                                            department = employeeDepartment, onDepartmentChange = { employeeDepartment = it },
                                            status = employeeStatus,
                                            onStatusChange = { selected ->
                                                employeeStatus = selected; employeeLoading = true
                                                lifecycleScope.launch {
                                                    val result = withContext(Dispatchers.IO) { fetchEmployees(apiBase, token!!, selected) }
                                                    employeeLoading = false
                                                    result.onSuccess { employees = it; employeeError = "" }.onFailure { employeeError = it.message ?: "कर्मचारी यादी मिळाली नाही." }
                                                }
                                            },
                                            employeeClassFilter = employeeClassFilter, onEmployeeClassFilterChange = { employeeClassFilter = it },
                                            designationFilter = employeeDesignationFilter, onDesignationFilterChange = { employeeDesignationFilter = it },
                                            onRefresh = {
                                                employeeLoading = true
                                                lifecycleScope.launch {
                                                    val result = withContext(Dispatchers.IO) { fetchEmployees(apiBase, token!!) }
                                                    employeeLoading = false
                                                    result.onSuccess { employees = it; employeeError = "" }
                                                        .onFailure { failure ->
                                                            val detail = failure.message ?: "कर्मचारी यादी मिळाली नाही."
                                                            if (detail.contains("HTTP 401") || detail.contains("Session expired", ignoreCase = true) || detail.contains("invalid", ignoreCase = true)) {
                                                                tokenVault.clear()
                                                                prefs.edit().remove("session_token").apply()
                                                                token = null
                                                                setupMode = false
                                                                activeScreen = "home"
                                                                employees = emptyList()
                                                                employeeError = ""
                                                                message = "Session कालबाह्य झाले आहे. कृपया Administrator PIN ने पुन्हा Login करा."
                                                            } else employeeError = detail
                                                        }
                                                }
                                            },
                                            onBack = { activeScreen = "home" },
                                            onOpenProfile = { employee ->
                                                if (employee.id == "__NEW__") { activeScreen = "employee-add" } else {
                                                profileLoading = true
                                                profileError = ""
                                                lifecycleScope.launch {
                                                    val result = withContext(Dispatchers.IO) { fetchEmployeeProfile(apiBase, token!!, employee.id) }
                                                    profileLoading = false
                                                    result.onSuccess { selectedEmployeeProfile = it; activeScreen = "employee-profile" }
                                                        .onFailure { profileError = it.message ?: "Profile मिळाली नाही." }
                                                }
                                                }
                                            }
                                        )
                                    } else if (activeScreen == "employee-profile") {
                                        EmployeeProfileScreen(selectedEmployeeProfile, profileLoading, profileError, onBack = { activeScreen = "employees" }, onAddHistory = { employeeFormError = ""; activeScreen = "employee-history-add" }, onEdit = { employeeFormError = ""; activeScreen = "employee-edit" }, onLifecycle = { employeeFormError = ""; activeScreen = "employee-lifecycle" }, onIdentity = { employeeFormError = ""; activeScreen = "employee-identity" })
                                    } else if (activeScreen == "employee-identity") {
                                        EmployeeIdentityScreen(employeeSaving, employeeFormError, { activeScreen = "employee-profile" }) { aadhaar, pan, pin, reason ->
                                            employeeSaving=true; employeeFormError=""
                                            val id=selectedEmployeeProfile?.optJSONObject("employee")?.optString("id").orEmpty()
                                            lifecycleScope.launch {
                                                val result=withContext(Dispatchers.IO) { saveEmployeeIdentity(apiBase,token!!,id,aadhaar,pan,pin,reason) }
                                                employeeSaving=false
                                                result.onSuccess { profileLoading=true; val refreshed=withContext(Dispatchers.IO) { fetchEmployeeProfile(apiBase,token!!,id) }; profileLoading=false; refreshed.onSuccess { selectedEmployeeProfile=it; activeScreen="employee-profile" }.onFailure { employeeFormError=it.message ?: "Profile refresh failed." } }.onFailure { employeeFormError=it.message ?: "Identity save failed." }
                                            }
                                        }
                                    } else if (activeScreen == "employee-edit") {
                                        EmployeeEditScreen(selectedEmployeeProfile, employeeSaving, employeeFormError, { activeScreen = "employee-profile" }) { payload ->
                                            employeeSaving = true
                                            employeeFormError = ""
                                            val emp = selectedEmployeeProfile?.optJSONObject("employee")
                                            val employeeId = emp?.optString("id").orEmpty()
                                            val version = emp?.optInt("row_version", 0) ?: 0
                                            lifecycleScope.launch {
                                                val result = withContext(Dispatchers.IO) { updateEmployee(apiBase, token!!, employeeId, version, payload) }
                                                employeeSaving = false
                                                result.onSuccess {
                                                    profileLoading = true
                                                    val refreshed = withContext(Dispatchers.IO) { fetchEmployeeProfile(apiBase, token!!, employeeId) }
                                                    profileLoading = false
                                                    refreshed.onSuccess { selectedEmployeeProfile = it; activeScreen = "employee-profile" }
                                                        .onFailure { employeeFormError = it.message ?: "Profile refresh अयशस्वी." }
                                                }.onFailure { employeeFormError = it.message ?: "कर्मचारी बदल जतन करता आले नाहीत." }
                                            }
                                        }
                                    } else if (activeScreen == "employee-history-add") {
                                        EmployeeHistoryEntryScreen(
                                            profile = selectedEmployeeProfile,
                                            loading = employeeSaving,
                                            error = employeeFormError,
                                            onBack = { activeScreen = "employee-profile" },
                                            onSave = { kind, payload ->
                                                employeeSaving = true
                                                employeeFormError = ""
                                                val emp = selectedEmployeeProfile?.optJSONObject("employee")
                                                val id = emp?.optString("id").orEmpty()
                                                val version = emp?.optInt("row_version", 0) ?: 0
                                                lifecycleScope.launch {
                                                    val result = withContext(Dispatchers.IO) { addEmployeeHistory(apiBase, token!!, id, kind, version, payload) }
                                                    employeeSaving = false
                                                    result.onSuccess {
                                                        profileLoading = true
                                                        val refreshed = withContext(Dispatchers.IO) { fetchEmployeeProfile(apiBase, token!!, id) }
                                                        profileLoading = false
                                                        refreshed.onSuccess { selectedEmployeeProfile = it; activeScreen = "employee-profile" }
                                                            .onFailure { employeeFormError = it.message ?: "Profile refresh अयशस्वी." }
                                                    }.onFailure { employeeFormError = it.message ?: "History जतन करता आली नाही." }
                                                }
                                            }
                                        )
                                    } else if (activeScreen == "employee-lifecycle") {
                                        EmployeeLifecycleScreen(selectedEmployeeProfile, employeeSaving, employeeFormError, { activeScreen = "employee-profile" }) { status, date, reason ->
                                            employeeSaving = true
                                            employeeFormError = ""
                                            val emp = selectedEmployeeProfile?.optJSONObject("employee")
                                            val id = emp?.optString("id").orEmpty()
                                            val version = emp?.optInt("row_version", 0) ?: 0
                                            lifecycleScope.launch {
                                                val result = withContext(Dispatchers.IO) { updateEmployeeLifecycle(apiBase, token!!, id, version, status, date, reason) }
                                                employeeSaving = false
                                                result.onSuccess {
                                                    profileLoading = true
                                                    val refreshed = withContext(Dispatchers.IO) { fetchEmployeeProfile(apiBase, token!!, id) }
                                                    profileLoading = false
                                                    refreshed.onSuccess { selectedEmployeeProfile = it; activeScreen = "employee-profile" }
                                                        .onFailure { employeeFormError = it.message ?: "Profile refresh अयशस्वी." }
                                                }.onFailure { employeeFormError = it.message ?: "सेवा स्थिती बदलता आली नाही." }
                                            }
                                        }
                                    } else if (activeScreen == "employee-add") {
                                        EmployeeCreateScreen(employeeSaving, employeeFormError, { activeScreen = "employees" }) { payload ->
                                            employeeSaving = true
                                            employeeFormError = ""
                                            lifecycleScope.launch {
                                                val result = withContext(Dispatchers.IO) { createEmployee(apiBase, token!!, payload) }
                                                employeeSaving = false
                                                result.onSuccess {
                                                    activeScreen = "employees"
                                                    employeeLoading = true
                                                    val refreshed = withContext(Dispatchers.IO) { fetchEmployees(apiBase, token!!) }
                                                    employeeLoading = false
                                                    refreshed.onSuccess { employees = it; employeeError = "" }
                                                        .onFailure { employeeError = it.message ?: "यादी refresh अयशस्वी." }
                                                }.onFailure { employeeFormError = it.message ?: "कर्मचारी जतन करता आला नाही." }
                                            }
                                        }
                                    } else if (activeScreen == "bulk-history") {
                                        BulkPayPensionPreviewScreen(apiBase = apiBase, token = token!!, onBack = { activeScreen = "home" })
                                    } else if (activeScreen == "monthly") {
                                        MonthlySalaryBillScreen(apiBase = apiBase, token = token!!, onBack = { activeScreen = "home" }, onOpenRates = { activeScreen = "pay" })
                                    } else if (activeScreen == "difference") {
                                        DifferenceBillScreen(apiBase = apiBase, token = token!!, onBack = { activeScreen = "home" })
                                    } else {
                                        Text(when (activeScreen) { "pay" -> "Pay Profile Setup"; else -> "Reports & PDF" }, color = Gold, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                                        Text("या विभागाची जोडणी पुढील टप्प्यात केली जाईल.", color = Muted, fontSize = 13.sp)
                                        Button(onClick = { activeScreen = "home" }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)) { Text("मुख्य Dashboard") }
                                    }
                                }
                            }
                        }
                        if (token == null || activeScreen == "backup") Text(message, color = Muted, fontSize = 12.sp)
                        if (activeScreen == "backup" || token == null) Text("Google Drive OAuth connection आणि encrypted backup status येथे दाखवला जाईल.", color = Muted, fontSize = 12.sp)
                        if (token == null || activeScreen == "backup") Text("Package ID: edu.shripurwade.salaryslip", color = Muted, fontSize = 10.sp)
                        if (token == null || activeScreen == "backup") Text("PIN किंवा session token logs/GitHub मध्ये साठवले जात नाहीत.", color = Muted, fontSize = 10.sp)
                        if (token != null) {
                            FixedBottomNavigation(
                                selected = when (activeScreen) {
                                    "employees", "employee-profile", "employee-edit", "employee-add", "employee-history-add", "employee-lifecycle" -> "employees"
                                    "monthly", "difference", "pay" -> "salary"
                                    "reports" -> "reports"
                                    "backup" -> "settings"
                                    else -> "home"
                                },
                                onSelect = { destination ->
                                    when (destination) {
                                        "employees" -> {
                                            if (employees.isEmpty() && !employeeLoading) {
                                                employeeLoading = true
                                                lifecycleScope.launch {
                                                    val result = withContext(Dispatchers.IO) { fetchEmployees(apiBase, token!!) }
                                                    employeeLoading = false
                                                    result.onSuccess { employees = it; employeeError = "" }.onFailure { employeeError = it.message ?: "कर्मचारी यादी मिळाली नाही." }
                                                }
                                            }
                                            activeScreen = "employees"
                                        }
                                        "salary" -> activeScreen = "monthly"
                                        "reports" -> activeScreen = "reports"
                                        "settings" -> activeScreen = "backup"
                                        else -> activeScreen = "home"
                                    }
                                }
                            )
                        }
                    }
                    if (showExitConfirmation) {
                        PremiumConfirmDialog(
                            title = "अॅप बंद करायचे आहे?",
                            message = "तुम्हाला Salary Slip App मधून बाहेर पडायचे आहे का?",
                            icon = "🚪",
                            confirmLabel = "होय, बाहेर पडा",
                            cancelLabel = "नाही, थांबा",
                            confirmPalette = "red",
                            onDismiss = { showExitConfirmation = false },
                            onConfirm = { showExitConfirmation = false; this@MainActivity.finish() }
                        )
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

    private fun fetchEmployees(base: String, token: String, status: String = "ACTIVE"): Result<List<EmployeeRecord>> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        val conn = (URL(base.trim().trimEnd('/') + "/api/employees?status=" + java.net.URLEncoder.encode(status, "UTF-8")).openConnection() as HttpURLConnection)
        conn.requestMethod = "GET"
        conn.connectTimeout = 15000
        conn.readTimeout = 20000
        conn.setRequestProperty("Authorization", "Bearer " + token)
        conn.setRequestProperty("Accept", "application/json")
        val code = conn.responseCode
        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
        conn.disconnect()
        val json = JSONObject(body)
        if (code !in 200..299) throw IllegalStateException("कर्मचारी API HTTP " + code + ": " + json.optString("error", body.take(240)))
        val rows = json.optJSONArray("employees") ?: throw IllegalStateException("API प्रतिसादात employees यादी नाही.")
        buildList {
            for (i in 0 until rows.length()) {
                val row = rows.getJSONObject(i)
                add(EmployeeRecord(row.optString("id"), row.optString("full_name_mr", "—"),
                    row.optString("sevarth_id", "—"), row.optString("designation_code", "—"),
                    row.optString("department_code", ""), row.optString("status", "ACTIVE"),
                    row.optString("employee_class", ""), row.optInt("employee_order", i + 1)))
            }
        }
    }

    private fun createEmployee(base: String, token: String, payload: JSONObject): Result<Unit> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        val endpoint = base.trim().trimEnd('/') + "/api/employees"
        val conn = URL(endpoint).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.connectTimeout = 15000
        conn.readTimeout = 25000
        conn.doOutput = true
        conn.setRequestProperty("Authorization", "Bearer " + token)
        conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(payload.toString().toByteArray(StandardCharsets.UTF_8)) }
        try {
            val code = conn.responseCode
            val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
            val json = JSONObject(body)
            if (code !in 200..299 || !json.optBoolean("created")) {
                val details = json.optJSONArray("details")
                val detailText = if (details != null) (0 until details.length()).joinToString("; ") { details.optString(it) } else ""
                throw IllegalStateException(json.optString("error", "Employee create failed.") + if (detailText.isNotBlank()) ": " + detailText else "")
            }
        } finally { conn.disconnect() }
    }

    private fun updateEmployee(base: String, token: String, employeeId: String, baseVersion: Int, payload: JSONObject): Result<Unit> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        require(employeeId.isNotBlank() && baseVersion > 0) { "कर्मचारी Profile पुन्हा लोड करा." }
        val body = JSONObject(payload.toString()).put("baseVersion", baseVersion)
        val conn = URL(base.trim().trimEnd('/') + "/api/employees/" + employeeId).openConnection() as HttpURLConnection
        conn.requestMethod = "PUT"; conn.connectTimeout = 15000; conn.readTimeout = 30000; conn.doOutput = true
        conn.setRequestProperty("Authorization", "Bearer " + token); conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(body.toString().toByteArray(StandardCharsets.UTF_8)) }
        try {
            val code = conn.responseCode
            val response = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
            val json = JSONObject(response)
            if (code !in 200..299 || !json.optBoolean("updated")) {
                val details = json.optJSONArray("details")
                val detailText = if (details != null) (0 until details.length()).joinToString("; ") { details.optString(it) } else ""
                val message = json.optString("error", if (code == 409) "कर्मचारी माहिती बदलली आहे. Profile पुन्हा उघडा." else "Employee update failed.")
                throw IllegalStateException(message + if (detailText.isNotBlank()) ": " + detailText else "")
            }
        } finally { conn.disconnect() }
    }

    private fun updateEmployeeLifecycle(base: String, token: String, employeeId: String, baseVersion: Int, status: String, effectiveDate: String, reason: String): Result<Unit> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        require(employeeId.isNotBlank() && baseVersion > 0) { "कर्मचारी Profile पुन्हा लोड करा." }
        require(status == "RETIRED" || status == "RELEASED") { "अवैध सेवा स्थिती." }
        val body = JSONObject().put("baseVersion", baseVersion).put("status", status).put("effectiveDate", effectiveDate).put("reason", reason.trim())
        val conn = URL(base.trim().trimEnd('/') + "/api/employees/" + employeeId + "/lifecycle").openConnection() as HttpURLConnection
        conn.requestMethod = "POST"; conn.connectTimeout = 15000; conn.readTimeout = 30000; conn.doOutput = true
        conn.setRequestProperty("Authorization", "Bearer " + token); conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(body.toString().toByteArray(StandardCharsets.UTF_8)) }
        try {
            val code = conn.responseCode
            val response = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
            val json = JSONObject(response)
            if (code !in 200..299 || !json.optBoolean("updated")) throw IllegalStateException(json.optString("error", "सेवा स्थिती बदल अयशस्वी."))
        } finally { conn.disconnect() }
    }

    private fun addEmployeeHistory(base: String, token: String, employeeId: String, kind: String, baseVersion: Int, payload: JSONObject): Result<Unit> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        require(employeeId.isNotBlank() && baseVersion > 0) { "कर्मचारी Profile पुन्हा लोड करा." }
        val body = JSONObject(payload.toString()).put("baseVersion", baseVersion)
        val conn = URL(base.trim().trimEnd('/') + "/api/employees/" + employeeId + "/history/" + kind).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"; conn.connectTimeout = 15000; conn.readTimeout = 30000; conn.doOutput = true
        conn.setRequestProperty("Authorization", "Bearer " + token); conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(body.toString().toByteArray(StandardCharsets.UTF_8)) }
        try {
            val code = conn.responseCode
            val response = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
            val json = JSONObject(response)
            if (code !in 200..299 || !json.optBoolean("created")) throw IllegalStateException(json.optString("error", "History API failed."))
        } finally { conn.disconnect() }
    }

    private fun saveEmployeeIdentity(base:String, token:String, employeeId:String, aadhaar:String, pan:String, pin:String, reason:String):Result<Unit> = runCatching {
    require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
    val conn=(URL(base.trim().trimEnd('/')+"/api/employees/"+employeeId+"/identity").openConnection() as HttpURLConnection)
    conn.requestMethod="POST"; conn.doOutput=true; conn.connectTimeout=15000; conn.readTimeout=20000
    conn.setRequestProperty("Authorization","Bearer "+token); conn.setRequestProperty("Content-Type","application/json")
    val payload=JSONObject().put("aadhaar",aadhaar).put("pan",pan.uppercase()).put("adminPin",pin).put("reason",reason).toString()
    conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
    val code=conn.responseCode; val body=(if(code in 200..299)conn.inputStream else conn.errorStream)?.bufferedReader()?.use{it.readText()}?:"{}"
    conn.disconnect(); val result=JSONObject(body); if(code !in 200..299) throw IllegalStateException(result.optString("error","Identity save failed.")); Unit
}
private fun fetchEmployeeProfile(base: String, token: String, employeeId: String): Result<JSONObject> = runCatching {
        require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
        val conn = (URL(base.trim().trimEnd('/') + "/api/employees/" + employeeId + "/profile").openConnection() as HttpURLConnection)
        conn.requestMethod = "GET"
        conn.connectTimeout = 15000
        conn.readTimeout = 20000
        conn.setRequestProperty("Authorization", "Bearer " + token)
        conn.setRequestProperty("Accept", "application/json")
        val code = conn.responseCode
        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
        conn.disconnect()
        val json = JSONObject(body)
        if (code !in 200..299) throw IllegalStateException("Profile API HTTP " + code + ": " + json.optString("error", body.take(240)))
        json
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

 
private data class EmployeeRecord(
    val id: String, val name: String, val sevarthId: String,
    val designation: String, val departmentCode: String,
    val status: String, val employeeClass: String, val employeeOrder: Int
)

@Composable
private fun EmployeeMasterScreen(
    employees: List<EmployeeRecord>, loading: Boolean, error: String,
    query: String, onQueryChange: (String) -> Unit,
    department: String, onDepartmentChange: (String) -> Unit,
    status: String, onStatusChange: (String) -> Unit,
    employeeClassFilter: String, onEmployeeClassFilterChange: (String) -> Unit,
    designationFilter: String, onDesignationFilterChange: (String) -> Unit,
    onRefresh: () -> Unit, onBack: () -> Unit,
    onOpenProfile: (EmployeeRecord) -> Unit
) {
    var filtersExpanded by remember { mutableStateOf(false) }
    val visible = employees.filter { e ->
        (department == "ALL" || e.departmentCode == department) &&
        (employeeClassFilter == "ALL" || e.employeeClass == employeeClassFilter) &&
        (designationFilter == "ALL" || e.designation == designationFilter) &&
        (query.isBlank() || e.name.contains(query, true) || e.sevarthId.contains(query, true))
    }
    val designations = employees.map { it.designation }.filter { it.isNotBlank() && it != "—" }.distinct().sorted()
    val activeCount = employees.count { it.status == "ACTIVE" }
    val retiredCount = employees.count { it.status == "RETIRED" }
    val releasedCount = employees.count { it.status == "RELEASED" }
    val activeFilterCount = listOf(status != "ACTIVE", department != "ALL", employeeClassFilter != "ALL", designationFilter != "ALL").count { it }
    Column(verticalArrangement = Arrangement.spacedBy(13.dp), modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text("STAFF & PAYROLL  /  DIRECTORY", color = Gold, fontSize = 9.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.7.sp)
                Text("Employee Master", color = Color.White, fontSize = 27.sp, fontWeight = FontWeight.ExtraBold)
                Text("कर्मचारी व्यवस्थापन • Central Database", color = Muted, fontSize = 11.sp)
            }
            Box(Modifier.size(46.dp).background(Color(0xFF243654), RoundedCornerShape(15.dp)).border(1.dp, Gold.copy(alpha = 0.5f), RoundedCornerShape(15.dp)).clickable(enabled = !loading, onClick = onRefresh), contentAlignment = Alignment.Center) {
                Text(if (loading) "…" else "↻", color = Gold, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            }
        }
        Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color(0xFF1B2B4B)), border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFB9F5D2))) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("EMPLOYEE OVERVIEW", color = Muted, fontSize = 9.sp, letterSpacing = 1.5.sp, fontWeight = FontWeight.Bold)
                        Text(employees.size.toString(), color = Color.White, fontSize = 31.sp, fontWeight = FontWeight.ExtraBold)
                        Text("एकूण नोंदणीकृत कर्मचारी", color = Muted, fontSize = 10.sp)
                    }
                    Box(Modifier.size(52.dp).background(Gold.copy(alpha = 0.13f), RoundedCornerShape(17.dp)), contentAlignment = Alignment.Center) {
                        Text("♙", color = Gold, fontSize = 28.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                    listOf(Triple("कार्यरत", activeCount, Color(0xFF65D6A2)), Triple("सेवानिवृत्त", retiredCount, Gold), Triple("सेवामुक्त", releasedCount, Color(0xFF9FB8E5))).forEach { item ->
                        Column(Modifier.weight(1f).background(Color(0xFF243654), RoundedCornerShape(12.dp)).padding(vertical = 9.dp, horizontal = 7.dp)) {
                            Text(item.second.toString(), color = item.third, fontSize = 19.sp, fontWeight = FontWeight.ExtraBold)
                            Text(item.first, color = Muted, fontSize = 9.sp, maxLines = 1)
                        }
                    }
                }
            }
        }
        OutlinedTextField(value = query, onValueChange = onQueryChange, modifier = Modifier.fillMaxWidth(),
            label = { Text("नाव किंवा Sevarth ID शोधा") }, placeholder = { Text("कर्मचारी शोधा…") },
            singleLine = true, shape = RoundedCornerShape(16.dp), leadingIcon = { Text("⌕", color = Gold, fontSize = 22.sp) })
        Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(17.dp), colors = CardDefaults.cardColors(containerColor = Color(0xFF1B2B4B)), border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFB9F5D2))) {
            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(Modifier.fillMaxWidth().clickable { filtersExpanded = !filtersExpanded }, verticalAlignment = Alignment.CenterVertically) {
                    Text("⚙", color = Gold, fontSize = 17.sp)
                    Spacer(Modifier.size(8.dp))
                    Column(Modifier.weight(1f)) {
                        Text("Filters", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(if (activeFilterCount == 0) "सर्व कर्मचारी • कोणताही अतिरिक्त फिल्टर नाही" else "$activeFilterCount फिल्टर लागू", color = Muted, fontSize = 10.sp)
                    }
                    if (activeFilterCount > 0) Box(Modifier.background(Gold, RoundedCornerShape(20.dp)).padding(horizontal = 8.dp, vertical = 4.dp)) { Text(activeFilterCount.toString(), color = Navy, fontSize = 10.sp, fontWeight = FontWeight.Bold) }
                    Text(if (filtersExpanded) "⌃" else "⌄", color = Gold, fontSize = 22.sp, modifier = Modifier.padding(start = 9.dp))
                }
                if (filtersExpanded) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text("कर्मचारी स्थिती", color = Color(0xFFD5E0F0), fontSize = 10.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false, modifier = Modifier.weight(1f))
                        Premium3DButton("↺ Reset", modifier = Modifier.width(82.dp).heightIn(min = 38.dp), palette = "blue", fontSize = 10.sp) { onStatusChange("ACTIVE"); onDepartmentChange("ALL"); onEmployeeClassFilterChange("ALL"); onDesignationFilterChange("ALL"); onQueryChange("") }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        listOf("ACTIVE" to "कार्यरत", "RETIRED" to "सेवानिवृत्त", "RELEASED" to "सेवामुक्त", "ALL" to "सर्व").forEach { (v,l) -> EmployeeFilterPill(l, status == v, Modifier.weight(1f)) { onStatusChange(v) } }
                    }
                    Text("शाळा विभाग", color = Color(0xFFD5E0F0), fontSize = 10.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("ALL" to "सर्व", "PRIMARY" to "प्राथमिक", "SECONDARY" to "माध्यमिक").forEach { (v,l) -> EmployeeFilterPill(l, department == v, Modifier.weight(1f)) { onDepartmentChange(v) } }
                    }
                    Text("कर्मचारी वर्ग", color = Color(0xFFD5E0F0), fontSize = 10.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("ALL" to "सर्व वर्ग", "CLASS_3" to "वर्ग 3", "CLASS_4" to "वर्ग 4").forEach { (v,l) -> EmployeeFilterPill(l, employeeClassFilter == v, Modifier.weight(1f)) { onEmployeeClassFilterChange(v) } }
                    }
                    if (designations.isNotEmpty()) {
                        Text("पद / DESIGNATION", color = Color(0xFFD5E0F0), fontSize = 10.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            EmployeeFilterPill("सर्व पदे", designationFilter == "ALL") { onDesignationFilterChange("ALL") }
                            designations.forEach { v -> EmployeeFilterPill(v, designationFilter == v) { onDesignationFilterChange(v) } }
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Premium3DButton("✓ फिल्टर लागू करा", modifier = Modifier.weight(1f), palette = "green") { filtersExpanded = false }
                        Premium3DButton("फिल्टर बंद करा", modifier = Modifier.weight(1f), palette = "blue") { filtersExpanded = false }
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("कर्मचारी यादी", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                Text("निवडलेल्या फिल्टरनुसार कर्मचारी", color = Muted, fontSize = 10.sp)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(visible.size.toString(), color = Gold, fontSize = 25.sp, fontWeight = FontWeight.ExtraBold)
                Text("एकूण ${employees.size}", color = Muted, fontSize = 9.sp)
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Premium3DButton("← Dashboard", modifier = Modifier.weight(0.85f), palette = "blue", onClick = onBack)
            Premium3DButton("+ नवीन कर्मचारी", modifier = Modifier.weight(1.15f)) { onOpenProfile(EmployeeRecord("__NEW__", "", "", "", "", "ACTIVE", "", 1)) }
        }
        if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A80), fontSize = 12.sp)
        if (visible.isEmpty() && !loading) {
            Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = Color(0xFF1B2B4B)), shape = RoundedCornerShape(16.dp)) {
                Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Text("⌕", color = Gold, fontSize = 34.sp)
                    Text("कर्मचारी सापडले नाहीत", color = Color.White, fontWeight = FontWeight.Bold)
                    Text("Search किंवा Filter बदलून पुन्हा प्रयत्न करा.", color = Muted, fontSize = 11.sp)
                }
            }
        }
        visible.forEach { e ->
            val stateLabel = when(e.status) { "RETIRED" -> "सेवानिवृत्त"; "RELEASED" -> "सेवामुक्त"; else -> "कार्यरत" }
            val stateColor = if (e.status == "ACTIVE") Color(0xFF65D6A2) else Gold
            Card(modifier = Modifier.fillMaxWidth().clickable { onOpenProfile(e) }, colors = CardDefaults.cardColors(containerColor = Color(0xFF1B2B4B)), shape = RoundedCornerShape(18.dp), border = androidx.compose.foundation.BorderStroke(1.8.dp, Color(0xFFD8B45A))) {
                Column(Modifier.fillMaxWidth().padding(horizontal = 17.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(e.name, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, lineHeight = 24.sp, maxLines = 3)
                            Text("SEVARTH ID  •  " + e.sevarthId, color = Color(0xFFD5E0F0), fontSize = 13.sp, letterSpacing = 0.4.sp)
                        }
                        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Box(Modifier.background(stateColor.copy(alpha = 0.13f), RoundedCornerShape(8.dp)).border(1.dp, stateColor.copy(alpha = 0.25f), RoundedCornerShape(8.dp)).padding(horizontal = 8.dp, vertical = 5.dp)) {
                                Text(stateLabel, color = stateColor, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                    Box(Modifier.fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.07f)))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        val deptLabel = if (e.departmentCode == "PRIMARY") "प्राथमिक" else "माध्यमिक"
                        val classLabel = if (e.employeeClass == "CLASS_4") "वर्ग 4" else "वर्ग 3"
                        listOf(deptLabel, e.designation, classLabel).forEachIndexed { index, label ->
                            val outline = listOf(Color(0xFF45C8FF), Color(0xFFFFD34F), Color(0xFFFF72C6))[index]
                            Box(Modifier.weight(1f).background(Color(0xFF172A49), RoundedCornerShape(9.dp)).border(1.2.dp, outline, RoundedCornerShape(9.dp)).padding(horizontal = 6.dp, vertical = 8.dp), contentAlignment = Alignment.Center) {
                                Text(label, color = Color.White, fontSize = 9.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                            }
                        }
                    }
                }
            }
        }
        if (loading) Text("कर्मचारी माहिती लोड होत आहे...", color = Muted, fontSize = 11.sp)
    }
}

@Composable
private fun EmployeeFilterPill(label: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val colors = if (selected) listOf(Color(0xFFFFE9A0), Color(0xFFD8A936), Color(0xFF98651A)) else listOf(Color(0xFF344B70), Color(0xFF172944), Color(0xFF0D1B32))
    val shape = RoundedCornerShape(12.dp)
    Box(modifier.heightIn(min = 36.dp).shadow(4.dp, shape).clip(shape).background(Brush.verticalGradient(colors)).border(1.dp, if (selected) Color(0xFFFFE8A0) else Color(0xFF6E88AC), shape).clickable(onClick = onClick).padding(horizontal = 6.dp, vertical = 7.dp), contentAlignment = Alignment.Center) {
        Text((if (selected) "✓ " else "") + label, color = if (selected) Color(0xFF101D3A) else Color(0xFFF4F7FF), fontSize = 9.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, softWrap = false)
    }
}

@Composable
private fun Premium3DButton(label: String, modifier: Modifier = Modifier, palette: String = "gold", textColor: Color? = null, fontSize: androidx.compose.ui.unit.TextUnit = 13.sp, onClick: () -> Unit) {
    val colors = when (palette) {
        "blue" -> listOf(Color(0xFF8BDFFF), Color(0xFF1688D9), Color(0xFF064A91))
        "green" -> listOf(Color(0xFF9BFFC5), Color(0xFF18B66A), Color(0xFF056238))
        "purple" -> listOf(Color(0xFFE1C1FF), Color(0xFF9149E0), Color(0xFF4B208E))
        "red" -> listOf(Color(0xFFFFA6B0), Color(0xFFE6384F), Color(0xFF94152E))
        else -> listOf(Color(0xFFFFF0B5), Color(0xFFE0B43D), Color(0xFF8E5B12))
    }
    val shape = RoundedCornerShape(15.dp)
    Box(modifier.heightIn(min = 54.dp).shadow(9.dp, shape).clip(shape).background(colors.last(), shape).border(1.5.dp, Color(0xFFFFE9A8), shape).clickable(onClick = onClick).padding(bottom = 4.dp)) {
        Box(Modifier.fillMaxWidth().heightIn(min = 50.dp).clip(shape).background(Brush.verticalGradient(colors)).border(1.dp, Color.White.copy(alpha = 0.62f), shape).padding(horizontal = 12.dp, vertical = 10.dp), contentAlignment = Alignment.Center) {
            Text(label, color = textColor ?: if (palette == "gold") Color(0xFF142544) else Color.White, fontWeight = FontWeight.ExtraBold, fontSize = fontSize, maxLines = 2, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        }
    }
}
private fun displayDate(value: String): String = runCatching {
    val raw = value.trim()
    val date = if (raw.matches(Regex("\\d{4}-\\d{2}-\\d{2}"))) java.time.LocalDate.parse(raw) else java.time.LocalDate.parse(raw, java.time.format.DateTimeFormatter.ofPattern("dd-MM-uuuu"))
    date.format(java.time.format.DateTimeFormatter.ofPattern("dd-MM-uuuu"))
}.getOrDefault(value)

private fun apiDate(value: String): String? = runCatching { java.time.LocalDate.parse(value.trim(), java.time.format.DateTimeFormatter.ofPattern("dd-MM-uuuu")).format(java.time.format.DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()

private fun displayMonth(value: String): String = runCatching { java.time.YearMonth.parse(value.trim().take(7), java.time.format.DateTimeFormatter.ofPattern("uuuu-MM")).format(java.time.format.DateTimeFormatter.ofPattern("MMM-uuuu", java.util.Locale.ENGLISH)) }.getOrDefault(value)

private fun apiMonth(value: String): String? = runCatching { java.time.YearMonth.parse(value.trim(), java.time.format.DateTimeFormatter.ofPattern("MMM-uuuu", java.util.Locale.ENGLISH)).format(java.time.format.DateTimeFormatter.ofPattern("uuuu-MM")) }.getOrNull()

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DatePickerField(value: String, label: String, onValueChange: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val initial = remember(value) { runCatching { java.time.LocalDate.parse(apiDate(value) ?: "").atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toEpochMilli() }.getOrNull() }
    val state = rememberDatePickerState(initialSelectedDateMillis = initial)
    OutlinedTextField(
        value = value, onValueChange = {}, readOnly = true, modifier = Modifier.fillMaxWidth().clickable { open = true },
        label = { Text(label) }, placeholder = { Text("DD-MM-YYYY") },
        trailingIcon = { Text("▦", color = Gold, modifier = Modifier.clickable { open = true }.padding(10.dp), fontSize = 20.sp) },
        singleLine = true
    )
    if (open) DatePickerDialog(
        onDismissRequest = { open = false },
        confirmButton = { TextButton(onClick = {
            state.selectedDateMillis?.let { millis ->
                val date = java.time.Instant.ofEpochMilli(millis).atZone(java.time.ZoneOffset.UTC).toLocalDate()
                onValueChange(date.format(java.time.format.DateTimeFormatter.ofPattern("dd-MM-uuuu")))
            }
            open = false
        }) { Text("निवडा", color = Gold, fontWeight = FontWeight.Bold) } },
        dismissButton = { TextButton(onClick = { open = false }) { Text("रद्द करा", color = Color.White) } },
    ) { DatePicker(state = state, showModeToggle = true, colors = androidx.compose.material3.DatePickerDefaults.colors(containerColor = Ink)) }
}

@Composable
private fun MonthYearPickerField(value: String, label: String, onValueChange: (String) -> Unit) {
    val current = remember(value) { runCatching { java.time.YearMonth.parse(apiMonth(value) ?: "") }.getOrDefault(java.time.YearMonth.now()) }
    var open by remember { mutableStateOf(false) }
    var month by remember(open) { mutableIntStateOf(current.monthValue) }
    var year by remember(open) { mutableIntStateOf(current.year) }
    OutlinedTextField(
        value = value, onValueChange = {}, readOnly = true, modifier = Modifier.fillMaxWidth().clickable { open = true },
        label = { Text(label) }, placeholder = { Text("MMM-YYYY") },
        trailingIcon = { Text("▦", color = Gold, modifier = Modifier.clickable { open = true }.padding(10.dp), fontSize = 20.sp) },
        singleLine = true
    )
    if (open) AlertDialog(
        onDismissRequest = { open = false },
        containerColor = Ink,
        title = { Text("महिना आणि वर्ष निवडा", color = Gold, fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("वर्ष", color = Color.White, fontWeight = FontWeight.SemiBold)
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(onClick = { year = (year - 1).coerceAtLeast(1900) }) { Text("−", color = Gold, fontSize = 22.sp) }
                    Text(year.toString(), color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    TextButton(onClick = { year = (year + 1).coerceAtMost(2200) }) { Text("+", color = Gold, fontSize = 22.sp) }
                }
                Text("महिना", color = Color.White, fontWeight = FontWeight.SemiBold)
                val months = listOf("Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec")
                for (row in 0..3) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (col in 0..2) {
                        val m = row * 3 + col + 1
                        Premium3DButton(months[m - 1], modifier = Modifier.weight(1f).height(38.dp), palette = if (month == m) "gold" else "blue", fontSize = 11.sp) { month = m }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = {
            onValueChange(java.time.YearMonth.of(year, month).format(java.time.format.DateTimeFormatter.ofPattern("MMM-uuuu", java.util.Locale.ENGLISH)))
            open = false
        }) { Text("निवडा", color = Gold, fontWeight = FontWeight.Bold) } },
        dismissButton = { TextButton(onClick = { open = false }) { Text("रद्द करा", color = Color.White) } }
    )
}

@Composable
private fun EmployeeCreateScreen(loading: Boolean, error: String, onBack: () -> Unit, onSave: (JSONObject) -> Unit) {
    var sevarth by remember { mutableStateOf("") }; var name by remember { mutableStateOf("") }; var designation by remember { mutableStateOf("") }
    var department by remember { mutableStateOf("PRIMARY") }; var employeeClass by remember { mutableStateOf("CLASS_3") }; var order by remember { mutableStateOf("1") }
    var gender by remember { mutableStateOf("") }; var mobile by remember { mutableStateOf("") }; var dob by remember { mutableStateOf("") }; var appointment by remember { mutableStateOf("") }; var salaryMonth by remember { mutableStateOf("") }
    Column(verticalArrangement = Arrangement.spacedBy(9.dp), modifier = Modifier.fillMaxWidth()) {
        Text("नवीन कर्मचारी नोंदणी", color = Gold, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Text("तारीख DD-MM-YYYY आणि वेतन प्रभावी महिना MMM-YYYY स्वरूपात भरा.", color = Muted, fontSize = 12.sp)
        Button(onClick = onBack, colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("← Employee Master") }
        
        OutlinedTextField(sevarth, { sevarth = it }, Modifier.fillMaxWidth(), label = { Text("Sevarth ID") }, singleLine = true)
        OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("कर्मचारी पूर्ण नाव (मराठी)") }, singleLine = true)
        OutlinedTextField(designation, { designation = it }, Modifier.fillMaxWidth(), label = { Text("Designation Code") }, singleLine = true)
        Text("विभाग", color = Muted)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { listOf("PRIMARY" to "प्राथमिक", "SECONDARY" to "माध्यमिक").forEach { (v,l) -> Button(onClick = { department = v }, colors = ButtonDefaults.buttonColors(containerColor = if (department == v) Gold else Ink, contentColor = if (department == v) Navy else Color.White)) { Text(l) } } }
        Text("कर्मचारी वर्ग", color = Muted)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { listOf("CLASS_3" to "वर्ग 3", "CLASS_4" to "वर्ग 4").forEach { (v,l) -> Button(onClick = { employeeClass = v }, colors = ButtonDefaults.buttonColors(containerColor = if (employeeClass == v) Gold else Ink, contentColor = if (employeeClass == v) Navy else Color.White)) { Text(l) } } }
        OutlinedTextField(order, { order = it.filter(Char::isDigit).take(4) }, Modifier.fillMaxWidth(), label = { Text("विभागातील कर्मचारी क्रमांक") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
        OutlinedTextField(gender, { gender = it }, Modifier.fillMaxWidth(), label = { Text("लिंग (ऐच्छिक)") }, singleLine = true)
        OutlinedTextField(mobile, { mobile = it.filter(Char::isDigit).take(10) }, Modifier.fillMaxWidth(), label = { Text("मोबाईल (ऐच्छिक, 10 अंक)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone))
        DatePickerField(dob, "जन्मतारीख", { dob = it })
        DatePickerField(appointment, "नियुक्ती दिनांक", { appointment = it })
        MonthYearPickerField(salaryMonth, "वेतन प्रभावी महिना", { salaryMonth = it })
        if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A80), fontSize = 12.sp)
        Button(onClick = {
            val payload = JSONObject().put("id", java.util.UUID.randomUUID().toString()).put("sevarthId", sevarth.trim()).put("fullNameMr", name.trim()).put("designationCode", designation.trim()).put("departmentCode", department).put("employeeClass", employeeClass).put("employeeOrder", order.toIntOrNull() ?: 0).put("gender", gender.trim().ifBlank { JSONObject.NULL }).put("mobile", mobile.trim().ifBlank { JSONObject.NULL }).put("dateOfBirth", apiDate(dob)).put("appointmentDate", apiDate(appointment)).put("salaryEffectiveMonth", apiMonth(salaryMonth)).put("status", "ACTIVE")
            onSave(payload)
        }, enabled = !loading && sevarth.isNotBlank() && name.isNotBlank() && designation.isNotBlank() && (order.toIntOrNull() ?: 0) > 0 && apiDate(dob) != null && apiDate(appointment) != null && apiMonth(salaryMonth) != null && (mobile.isBlank() || mobile.length == 10), modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)) { Text(if (loading) "जतन होत आहे..." else "कर्मचारी जतन करा", fontWeight = FontWeight.Bold) }
    }
}
@Composable
private fun EmployeeEditScreen(profile: JSONObject?, loading: Boolean, error: String, onBack: () -> Unit, onSave: (JSONObject) -> Unit) {
    val employee = profile?.optJSONObject("employee")
    var sevarth by remember(employee?.optString("sevarth_id")) { mutableStateOf(employee?.optString("sevarth_id").orEmpty()) }
    var name by remember(employee?.optString("full_name_mr")) { mutableStateOf(employee?.optString("full_name_mr").orEmpty()) }
    var designation by remember(employee?.optString("designation_code")) { mutableStateOf(employee?.optString("designation_code").orEmpty()) }
    var employeeClass by remember(employee?.optString("employee_class")) { mutableStateOf(employee?.optString("employee_class").orEmpty()) }
    var gender by remember(employee?.optString("gender")) { mutableStateOf(employee?.optString("gender").orEmpty()) }
    var mobile by remember(employee?.optString("mobile")) { mutableStateOf(employee?.optString("mobile").orEmpty()) }
    var dob by remember(employee?.optString("date_of_birth")) { mutableStateOf(displayDate(employee?.optString("date_of_birth").orEmpty())) }
    var appointment by remember(employee?.optString("appointment_date")) { mutableStateOf(displayDate(employee?.optString("appointment_date").orEmpty())) }
    var salaryMonth by remember(employee?.optString("salary_effective_month")) { mutableStateOf(displayMonth(employee?.optString("salary_effective_month").orEmpty())) }
    Column(verticalArrangement = Arrangement.spacedBy(9.dp), modifier = Modifier.fillMaxWidth()) {
        Text("कर्मचारी माहिती संपादित करा", color = Gold, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Text("विभाग आणि कर्मचारी क्रमांक येथे बदलता येणार नाहीत. त्यासाठी स्वतंत्र नियंत्रित प्रक्रिया वापरली जाईल.", color = Muted, fontSize = 12.sp)
        Button(onClick = onBack, colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("← Profile") }
        OutlinedTextField(sevarth, { sevarth = it.trim() }, Modifier.fillMaxWidth(), label = { Text("Sevarth ID") }, singleLine = true)
        OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("कर्मचारी पूर्ण नाव (मराठी)") }, singleLine = true)
        OutlinedTextField(designation, { designation = it.trim() }, Modifier.fillMaxWidth(), label = { Text("Designation Code") }, singleLine = true)
        Text("कर्मचारी वर्ग", color = Muted)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("CLASS_3" to "वर्ग 3", "CLASS_4" to "वर्ग 4").forEach { (v,l) ->
                Button(onClick = { employeeClass = v }, colors = ButtonDefaults.buttonColors(containerColor = if (employeeClass == v) Gold else Ink, contentColor = if (employeeClass == v) Navy else Color.White)) { Text(l) }
            }
        }
        OutlinedTextField(gender, { gender = it }, Modifier.fillMaxWidth(), label = { Text("लिंग (ऐच्छिक)") }, singleLine = true)
        OutlinedTextField(mobile, { mobile = it.filter(Char::isDigit).take(10) }, Modifier.fillMaxWidth(), label = { Text("मोबाईल (ऐच्छिक, 10 अंक)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone))
        DatePickerField(dob, "जन्मतारीख", { dob = it })
        DatePickerField(appointment, "नियुक्ती दिनांक", { appointment = it })
        MonthYearPickerField(salaryMonth, "वेतन प्रभावी महिना", { salaryMonth = it })
        if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A80), fontSize = 12.sp)
        val valid = employee != null && sevarth.isNotBlank() && name.isNotBlank() && designation.isNotBlank() &&
            employeeClass in listOf("CLASS_3", "CLASS_4") && apiDate(dob) != null &&
            apiDate(appointment) != null && apiMonth(salaryMonth) != null &&
            (mobile.isBlank() || mobile.length == 10)
        Button(onClick = {
            val payload = JSONObject()
                .put("sevarthId", sevarth.trim()).put("fullNameMr", name.trim())
                .put("designationCode", designation.trim()).put("employeeClass", employeeClass)
                .put("departmentCode", employee?.optString("department_code").orEmpty())
                .put("employeeOrder", employee?.optInt("employee_order", 0) ?: 0)
                .put("gender", gender.trim().ifBlank { JSONObject.NULL })
                .put("mobile", mobile.trim().ifBlank { JSONObject.NULL })
                .put("dateOfBirth", apiDate(dob)).put("appointmentDate", apiDate(appointment))
                .put("salaryEffectiveMonth", apiMonth(salaryMonth))
            onSave(payload)
        }, enabled = !loading && valid, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)) {
            Text(if (loading) "जतन होत आहे..." else "बदल जतन करा", fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun EmployeeHistoryEntryScreen(profile: JSONObject?, loading: Boolean, error: String, onBack: () -> Unit, onSave: (String, JSONObject) -> Unit) {
    var kind by remember { mutableStateOf("pay") }
    var date by remember { mutableStateOf("") }; var reason by remember { mutableStateOf("") }
    var commission by remember { mutableStateOf("7TH_CPC") }; var basic by remember { mutableStateOf("") }
    var grade by remember { mutableStateOf("") }; var level by remember { mutableStateOf("") }; var scale by remember { mutableStateOf("") }
    var bank by remember { mutableStateOf("") }; var branch by remember { mutableStateOf("") }; var account by remember { mutableStateOf("") }; var ifsc by remember { mutableStateOf("") }
    var pension by remember { mutableStateOf("GPF") }; var gpf by remember { mutableStateOf("") }; var dcps by remember { mutableStateOf("") }; var pran by remember { mutableStateOf("") }
    Column(verticalArrangement = Arrangement.spacedBy(9.dp), modifier = Modifier.fillMaxWidth()) {
        Text("नवीन Service History", color = Gold, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Button(onClick = onBack, colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("← Profile") }
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            listOf("pay" to "Pay", "bank" to "Bank", "pension" to "Pension").forEach { (v,l) -> Button(onClick = { kind = v }, colors = ButtonDefaults.buttonColors(containerColor = if (kind == v) Gold else Ink, contentColor = if (kind == v) Navy else Color.White)) { Text(l) } }
        }
        DatePickerField(date, "प्रभावी दिनांक", { date = it })
        if (kind == "pay") {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { listOf("6TH_CPC" to "6th CPC", "7TH_CPC" to "7th CPC").forEach { (v,l) -> Button(onClick = { commission = v }, colors = ButtonDefaults.buttonColors(containerColor = if (commission == v) Gold else Ink, contentColor = if (commission == v) Navy else Color.White)) { Text(l) } } }
            OutlinedTextField(basic, { basic = it.filter(Char::isDigit) }, Modifier.fillMaxWidth(), label = { Text("Basic Pay ₹") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            if (commission == "6TH_CPC") OutlinedTextField(grade, { grade = it.filter(Char::isDigit) }, Modifier.fillMaxWidth(), label = { Text("Grade Pay ₹") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            if (commission == "7TH_CPC") OutlinedTextField(level, { level = it }, Modifier.fillMaxWidth(), label = { Text("Pay Level") }, singleLine = true)
            OutlinedTextField(scale, { scale = it }, Modifier.fillMaxWidth(), label = { Text("Pay Scale (optional)") }, singleLine = true)
        } else if (kind == "bank") {
            OutlinedTextField(bank, { bank = it }, Modifier.fillMaxWidth(), label = { Text("Bank Name") })
            OutlinedTextField(branch, { branch = it }, Modifier.fillMaxWidth(), label = { Text("Branch Name") })
            OutlinedTextField(account, { account = it.filter(Char::isDigit).take(24) }, Modifier.fillMaxWidth(), label = { Text("Account Number (encrypted by server)") }, visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword))
            OutlinedTextField(ifsc, { ifsc = it.uppercase().take(11) }, Modifier.fillMaxWidth(), label = { Text("IFSC") }, singleLine = true)
            Text("खाते क्रमांक Server वर encrypted स्वरूपात साठवला जाईल.", color = Muted, fontSize = 11.sp)
        } else {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                listOf("GPF" to "GPF", "DCPS" to "DCPS", "NPS" to "NPS", "NOT_APPLICABLE" to "लागू नाही").forEach { (value, label) ->
                    Premium3DButton(label, modifier = Modifier.weight(1f).heightIn(min = 42.dp), palette = if (pension == value) "gold" else "blue", fontSize = 10.sp) { pension = value }
                }
            }
            if (pension == "GPF") OutlinedTextField(gpf, { gpf = it }, Modifier.fillMaxWidth(), label = { Text("GPF Account") }, visualTransformation = PasswordVisualTransformation())
            if (pension == "DCPS") OutlinedTextField(dcps, { dcps = it }, Modifier.fillMaxWidth(), label = { Text("DCPS Account") }, visualTransformation = PasswordVisualTransformation())
            if (pension == "NPS") OutlinedTextField(pran, { pran = it }, Modifier.fillMaxWidth(), label = { Text("PRAN") }, visualTransformation = PasswordVisualTransformation())
        }
        OutlinedTextField(reason, { reason = it }, Modifier.fillMaxWidth(), label = { Text("बदलाचे कारण (किमान 3 अक्षरे)") }, minLines = 2)
        if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A80), fontSize = 12.sp)
        val validDate = apiDate(date) != null
        val valid = when (kind) {
            "pay" -> basic.toIntOrNull() != null && (commission == "7TH_CPC" && level.isNotBlank() || commission == "6TH_CPC" && grade.toIntOrNull() != null)
            "bank" -> bank.isNotBlank() && branch.isNotBlank() && account.matches(Regex("^\\d{6,24}$")) && ifsc.matches(Regex("^[A-Z]{4}0[A-Z0-9]{6}$"))
            else -> pension == "NOT_APPLICABLE" || (pension == "GPF" && gpf.isNotBlank()) || (pension == "DCPS" && dcps.isNotBlank()) || (pension == "NPS" && pran.isNotBlank())
        }
        Button(onClick = {
            val payload = JSONObject().put("effectiveFrom", apiDate(date)).put("reason", reason.trim())
            when (kind) {
                "pay" -> payload.put("payCommission", commission).put("basicPay", basic.toInt()).put("gradePay", if (commission == "6TH_CPC") grade.toInt() else JSONObject.NULL).put("payLevel", level.ifBlank { JSONObject.NULL }).put("payScale", scale)
                "bank" -> payload.put("bankName", bank.trim()).put("branchName", branch.trim()).put("accountNumber", account).put("ifsc", ifsc)
                else -> payload.put("pensionType", pension).put("gpfAccount", gpf.ifBlank { JSONObject.NULL }).put("dcpsAccount", dcps.ifBlank { JSONObject.NULL }).put("pran", pran.ifBlank { JSONObject.NULL })
            }
            onSave(kind, payload)
        }, enabled = !loading && validDate && reason.trim().length >= 3 && valid, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)) { Text(if (loading) "जतन होत आहे..." else "History जतन करा", fontWeight = FontWeight.Bold) }
    }
}

@Composable
private fun EmployeeLifecycleScreen(profile: JSONObject?, loading: Boolean, error: String, onBack: () -> Unit, onSave: (String, String, String) -> Unit) {
    var status by remember { mutableStateOf("RETIRED") }
    var effectiveDate by remember { mutableStateOf("") }
    var reason by remember { mutableStateOf("") }
    val dateValid = apiDate(effectiveDate) != null
    val valid = dateValid && reason.trim().length >= 3
    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("सेवा स्थिती बदल", color = Gold, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Text(profile?.optJSONObject("employee")?.optString("full_name_mr", "कर्मचारी") ?: "कर्मचारी", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        Text("ही नोंद अधिकृत असून Audit History मध्ये जतन होईल. कृपया तपशील तपासूनच पुढे जा.", color = Muted, fontSize = 12.sp)
        Button(onClick = onBack, colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("← Profile वर परत") }
        Text("नवीन सेवा स्थिती", color = Muted, fontSize = 12.sp)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = { status = "RETIRED" }, modifier = Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = if(status == "RETIRED") Gold else Ink, contentColor = if(status == "RETIRED") Navy else Color.White)) { Text("सेवानिवृत्त") }
            Button(onClick = { status = "RELEASED" }, modifier = Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = if(status == "RELEASED") Gold else Ink, contentColor = if(status == "RELEASED") Navy else Color.White)) { Text("सेवामुक्त") }
        }
        DatePickerField(effectiveDate, "प्रभावी दिनांक", { effectiveDate = it })
        OutlinedTextField(value = reason, onValueChange = { reason = it }, modifier = Modifier.fillMaxWidth(), label = { Text("कारण (अनिवार्य)") }, placeholder = { Text("सेवानिवृत्ती / सेवामुक्तीचे कारण") }, minLines = 3, shape = RoundedCornerShape(12.dp))
        if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A80), fontSize = 12.sp)
        Text("टीप: ही प्रक्रिया कर्मचारी स्थिती बदलते. एकदा जतन झाल्यावर कर्मचारी Active यादीत दिसणार नाही.", color = Muted, fontSize = 11.sp)
        Button(onClick = { onSave(status, apiDate(effectiveDate) ?: "", reason.trim()) }, enabled = !loading && valid, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy), shape = RoundedCornerShape(13.dp)) {
            Text(if(loading) "जतन होत आहे..." else "सेवा स्थिती जतन करा", fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun EmployeeIdentityScreen(loading:Boolean,error:String,onBack:()->Unit,onSave:(String,String,String,String)->Unit) {
    var aadhaar by remember { mutableStateOf("") }; var pan by remember { mutableStateOf("") }; var pin by remember { mutableStateOf("") }; var reason by remember { mutableStateOf("कर्मचारी ओळखपत्र माहिती अद्ययावत") }
    Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(11.dp)) {
        Text("Identity & Documents",color=Gold,fontSize=22.sp,fontWeight=FontWeight.ExtraBold)
        Text("Aadhaar आणि PAN क्रमांक encrypted स्वरूपात साठवले जातील.",color=Color(0xFFD5E0F0),fontSize=12.sp)
        OutlinedTextField(aadhaar,{aadhaar=it.filter(Char::isDigit).take(12)},Modifier.fillMaxWidth(),label={Text("Aadhaar Number (12 digits)")},singleLine=true,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.NumberPassword))
        OutlinedTextField(pan,{pan=it.uppercase().filter(Char::isLetterOrDigit).take(10)},Modifier.fillMaxWidth(),label={Text("PAN Card Number")},singleLine=true)
        OutlinedTextField(pin,{pin=it.filter(Char::isDigit).take(12)},Modifier.fillMaxWidth(),label={Text("Administrator PIN")},singleLine=true,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.NumberPassword))
        OutlinedTextField(reason,{reason=it},Modifier.fillMaxWidth(),label={Text("बदलाचे कारण")},minLines=2)
        if(error.isNotBlank()) Text(error,color=Color(0xFFFF8A80),fontSize=12.sp)
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(9.dp)) {
            Premium3DButton("Cancel",modifier=Modifier.weight(1f),palette="blue",onClick=onBack)
            Premium3DButton(if(loading)"Saving..." else "Save Securely",modifier=Modifier.weight(1f),palette="green",onClick={ if(!loading && aadhaar.length==12 && pan.matches(Regex("[A-Z]{5}[0-9]{4}[A-Z]")) && pin.length in 6..12 && reason.trim().length>=3) onSave(aadhaar,pan,pin,reason.trim()) })
        }
    }
}

@Composable
private fun EmployeeProfileScreen(profile: JSONObject?, loading: Boolean, error: String, onBack: () -> Unit, onAddHistory: () -> Unit, onEdit: () -> Unit, onLifecycle: () -> Unit, onIdentity: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(13.dp), modifier = Modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text("EMPLOYEE RECORD  /  SERVICE PROFILE", color = Gold, fontSize = 9.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.5.sp)
            Text("कर्मचारी Profile", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold)
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Premium3DButton("← Directory", modifier = Modifier.weight(1f), palette = "blue", onClick = onBack)
            Premium3DButton("✎ Edit", modifier = Modifier.weight(1f), palette = "gold", onClick = onEdit)
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Premium3DButton("Identity Details", modifier = Modifier.weight(1f), palette = "green", onClick = onIdentity)
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Premium3DButton("+ Service History", modifier = Modifier.weight(1f), palette = "purple", onClick = onAddHistory)
            if (profile?.optJSONObject("employee")?.optString("status") == "ACTIVE") {
                Premium3DButton("Retirement / Release", modifier = Modifier.weight(1f), palette = "red", fontSize = 11.sp, onClick = onLifecycle)
            }
        }
        if (loading) Text("माहिती लोड होत आहे...", color = Muted, fontWeight = FontWeight.SemiBold)
        if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A80), fontWeight = FontWeight.SemiBold)
        profile?.let { data ->
            val e = data.optJSONObject("employee")
            if (e != null) {
                val status = e.optString("status", "")
                val dept = when (e.optString("department_code")) { "PRIMARY" -> "प्राथमिक विभाग"; "SECONDARY" -> "माध्यमिक विभाग"; else -> e.optString("department_code", "—").takeUnless { it == "null" }.orEmpty().ifBlank { "—" } }
                val empClass = when (e.optString("employee_class")) { "CLASS_3" -> "वर्ग 3"; "CLASS_4" -> "वर्ग 4"; else -> "—" }
                val gender = when (e.optString("gender")) { "MALE" -> "पुरुष"; "FEMALE" -> "महिला"; else -> e.optString("gender", "—").takeUnless { it == "null" }.orEmpty().ifBlank { "—" } }
                val designation = when (e.optString("designation_code")) {
                    "HEADMASTER" -> "मुख्याध्यापक"
                    "TEACHER_MALE", "TEACHER_FEMALE" -> "शिक्षक"
                    "ATTENDANT" -> "शिपाई"
                    "CLERK" -> "लिपिक"
                    "COOK" -> "स्वयंपाकी"
                    else -> e.optString("designation_code", "—").replace('_', ' ').takeUnless { it == "null" }.orEmpty().ifBlank { "—" }
                }
                Card(modifier = Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = Color(0xFF1B3153)), shape = RoundedCornerShape(20.dp), border = androidx.compose.foundation.BorderStroke(2.dp, Color(0xFF9BFFC5))) {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 19.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(e.optString("full_name_mr", "—"), color = Color.White, fontSize = 21.sp, lineHeight = 27.sp, fontWeight = FontWeight.ExtraBold, maxLines = 3)
                                Text("Sevarth ID : " + e.optString("sevarth_id", "—"), color = Color(0xFFD5E0F0), fontSize = 15.sp, fontWeight = FontWeight.Bold, lineHeight = 21.sp)
                            }
                            Box(Modifier.background(if (status == "ACTIVE") Color(0xFF087A4A) else Color(0xFF8E5B12), RoundedCornerShape(10.dp)).border(1.dp, Color(0xFFB9F5D2), RoundedCornerShape(10.dp)).padding(horizontal = 9.dp, vertical = 6.dp)) {
                                Text(if (status == "ACTIVE") "कार्यरत" else if (status == "RETIRED") "सेवानिवृत्त" else if (status == "RELEASED") "सेवामुक्त" else "—", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
                            }
                        }
                        Box(Modifier.fillMaxWidth().height(1.dp).background(Gold.copy(alpha = 0.35f)))
                        Text("वैयक्तिक व सेवा माहिती", color = Gold, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                        Column(Modifier.fillMaxWidth().background(Color(0xFF142846), RoundedCornerShape(16.dp)).padding(horizontal = 15.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            ProfileLine("कर्मचारी क्रमांक", e.optString("employee_order", "—"))
                            ProfileLine("विभाग", dept)
                            ProfileLine("पद", designation)
                            ProfileLine("कर्मचारी वर्ग", empClass)
                            ProfileLine("लिंग", gender)
                            ProfileLine("मोबाईल", e.optString("mobile", "—"))
                            ProfileLine("Aadhaar", if(e.optInt("has_aadhaar",0)==1) "नोंदवले आहे ••••" else "उपलब्ध नाही")
                            ProfileLine("PAN", if(e.optInt("has_pan",0)==1) "नोंदवले आहे ••••" else "उपलब्ध नाही")
                            ProfileLine("जन्मतारीख", displayDate(e.optString("date_of_birth", "—")))
                            ProfileLine("नियुक्ती दिनांक", displayDate(e.optString("appointment_date", "—")))
                            ProfileLine("सेवानिवृत्ती दिनांक", displayDate(e.optString("retirement_date").takeUnless { it == "null" }.orEmpty().ifBlank { "—" }))
                        }
                    }
                }
                ProfileHistorySection("Pay History", data.optJSONArray("payHistory"), listOf("effective_from" to "प्रभावी दिनांक", "pay_commission" to "वेतन आयोग", "basic_pay" to "Basic Pay", "grade_pay" to "Grade Pay", "pay_level" to "Pay Level", "pay_scale" to "Pay Scale", "change_reason" to "बदलाचे कारण"))
                ProfileHistorySection("Bank History", data.optJSONArray("bankHistory"), listOf("effective_from" to "प्रभावी दिनांक", "bank_name" to "बँक", "branch_name" to "शाखा", "ifsc" to "IFSC", "account_on_file" to "खाते तपशील उपलब्ध"))
                ProfileHistorySection("Pension History", data.optJSONArray("pensionHistory"), listOf("effective_from" to "प्रभावी दिनांक", "pension_type" to "योजना", "has_gpf_account" to "GPF खाते", "has_dcps_account" to "DCPS खाते", "has_pran" to "PRAN उपलब्ध"))
                ProfileHistorySection("Department Transfer History", data.optJSONArray("departmentHistory"), listOf("effective_date" to "दिनांक", "from_department_name" to "पूर्व विभाग", "to_department_name" to "नवीन विभाग", "transfer_reason" to "कारण"))
            }
        }
    }
}

@Composable
private fun ProfileLine(label: String, value: String) {
    val displayValue = value.takeUnless { it.isBlank() || it.equals("null", ignoreCase = true) } ?: "—"
    Column(Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().padding(vertical = 11.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(label, color = Color(0xFFD5E0F0), fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(0.9f))
            Text(displayValue, color = Color.White, fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.ExtraBold, textAlign = androidx.compose.ui.text.style.TextAlign.End, modifier = Modifier.weight(1.1f))
        }
        Box(Modifier.fillMaxWidth().height(0.7.dp).background(Color(0xFF7189A8).copy(alpha = 0.35f)))
    }
}

@Composable
private fun ProfileHistorySection(title: String, rows: org.json.JSONArray?, fields: List<Pair<String, String>>) {
    var expanded by remember(title) { mutableStateOf(false) }
    val count = rows?.length() ?: 0
    Card(modifier = Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = Color(0xFF1B3153)), shape = RoundedCornerShape(16.dp), border = androidx.compose.foundation.BorderStroke(1.2.dp, Gold.copy(alpha = 0.78f))) {
        Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(Modifier.fillMaxWidth().clickable { expanded = !expanded }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                Text("▤", color = Color(0xFFFFD36A), fontSize = 18.sp, fontWeight = FontWeight.Bold)
                Text(title, color = Color(0xFFFFD36A), fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, modifier = Modifier.weight(1f))
                Box(Modifier.background(Color(0xFF294668), RoundedCornerShape(20.dp)).padding(horizontal = 8.dp, vertical = 3.dp)) { Text(count.toString(), color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold) }
                Text(if (expanded) "⌃" else "⌄", color = Color(0xFFFFD36A), fontSize = 20.sp, fontWeight = FontWeight.Bold)
            }
            if (expanded) {
                if (count == 0) Text("इतिहास उपलब्ध नाही.", color = Color(0xFFB9C9DE), fontSize = 12.sp, fontWeight = FontWeight.Medium)
                else for (i in 0 until count) {
                    val item = rows?.optJSONObject(i) ?: continue
                    Column(Modifier.fillMaxWidth().background(Color(0xFF142846), RoundedCornerShape(11.dp)).padding(horizontal = 10.dp, vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        fields.forEach { (key, label) ->
                            val value = item.opt(key)
                            if (value != null && value != JSONObject.NULL) ProfileLine(label, if (key in listOf("effective_from", "effective_date")) displayDate(value.toString()) else value.toString())
                        }
                    }
                    if (i < count - 1) Box(Modifier.fillMaxWidth().height(1.dp).background(Gold.copy(alpha = 0.22f)))
                }
            }
        }
    }
}
private data class PayrollRateRecord(
    val effectiveFrom: String, val daPercentBp: Int, val hraPercentBp: Int,
    val taAmount: Int, val groupInsuranceAmount: Int
)

@Composable
private fun PayProfileSetupScreen(apiBase: String, token: String, onBack: () -> Unit) {
    var salaryMonth by remember { mutableStateOf(displayMonth(java.time.LocalDate.now().toString().take(7))) }
    var daPercent by remember { mutableStateOf("60") }
    var hraPercent by remember { mutableStateOf("10") }
    var taAmount by remember { mutableStateOf("1350") }
    var insuranceAmount by remember { mutableStateOf("0") }
    var loading by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var info by remember { mutableStateOf("महिन्याचे लागू दर तपासण्यासाठी महिना निवडा.") }
    var exists by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    fun loadRate() {
        val canonicalMonth = apiMonth(salaryMonth) ?: run { error = "महिना MMM-YYYY स्वरूपात भरा."; return }
        loading = true; error = ""; info = "दर तपासत आहे..."
        scope.launch {
            val result = withContext(Dispatchers.IO) { fetchPayrollRate(apiBase, token, canonicalMonth) }
            loading = false
            result.onSuccess { rate ->
                if (rate == null) {
                    exists = false
                    info = "या महिन्यासाठी लागू दर सापडले नाहीत. नवीन दर संच तयार करू शकता."
                } else {
                    exists = true
                    daPercent = "%.2f".format(java.util.Locale.US, rate.daPercentBp / 100.0)
                    hraPercent = "%.2f".format(java.util.Locale.US, rate.hraPercentBp / 100.0)
                    taAmount = rate.taAmount.toString()
                    insuranceAmount = rate.groupInsuranceAmount.toString()
                    info = "या महिन्यासाठी लागू दर संच मिळाला. प्रभावी दिनांक: " + rate.effectiveFrom + ". ऐतिहासिक दर immutable आहेत."
                }
            }.onFailure { error = it.message ?: "दर मिळवता आले नाहीत." }
        }
    }

    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Pay Profile Setup", color = Gold, fontWeight = FontWeight.Bold, fontSize = 21.sp)
        Text("DA, HRA आणि TA चे प्रभावी दिनांकानुसार दर. Group Insurance आणि Income Tax हे प्रत्येक महिन्यात कर्मचारीनिहाय Manual Entry मधून नोंदवायचे आहेत.", color = Muted, fontSize = 12.sp)
        MonthYearPickerField(salaryMonth, "दर लागू होण्याचा महिना", { salaryMonth = it; exists = false })
        Button(onClick = { loadRate() }, enabled = !loading && !saving, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text(if (loading) "दर तपासत आहे..." else "या महिन्याचे लागू दर पाहा") }
        if (exists) {
            Text("हा दर संच आधीपासून अस्तित्वात आहे. ऐतिहासिक दर immutable आहेत.", color = Gold, fontSize = 12.sp)
        } else {
            OutlinedTextField(value = daPercent, onValueChange = { daPercent = it.filter { ch -> ch.isDigit() || ch == '.' }.take(8) }, modifier = Modifier.fillMaxWidth(), label = { Text("DA दर (%)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
            OutlinedTextField(value = hraPercent, onValueChange = { hraPercent = it.filter { ch -> ch.isDigit() || ch == '.' }.take(8) }, modifier = Modifier.fillMaxWidth(), label = { Text("HRA दर (%)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
            OutlinedTextField(value = taAmount, onValueChange = { taAmount = it.filter(Char::isDigit).take(8) }, modifier = Modifier.fillMaxWidth(), label = { Text("TA रक्कम (₹)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            Button(onClick = {
                val da = daPercent.toDoubleOrNull(); val hra = hraPercent.toDoubleOrNull()
                val ta = taAmount.toIntOrNull(); val gi = insuranceAmount.toIntOrNull()
                if (da == null || hra == null || ta == null || gi == null || da < 0 || hra < 0 || ta < 0 || gi < 0 || da * 100 > Int.MAX_VALUE || hra * 100 > Int.MAX_VALUE) {
                    error = "सर्व दर वैध व शून्य किंवा त्यापेक्षा जास्त असावेत."
                } else {
                    saving = true; error = ""; info = "नवीन दर संच जतन करत आहे..."
                    scope.launch {
                        val result = withContext(Dispatchers.IO) { savePayrollRate(apiBase, token, salaryMonth, (da * 100).toInt(), (hra * 100).toInt(), ta, gi) }
                        saving = false
                        result.onSuccess { info = "नवीन दर संच यशस्वीपणे जतन झाला. Audit नोंद तयार झाली."; exists = true }
                            .onFailure { error = it.message ?: "दर जतन करता आले नाहीत." }
                    }
                }
            }, enabled = !saving && !loading && !exists, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy)) {
                Text(if (saving) "जतन करत आहे..." else "नवीन दर संच जतन करा", fontWeight = FontWeight.Bold)
            }
        }
        if (error.isNotBlank()) Text(error, color = Color(0xFFFF8A80), fontSize = 12.sp)
        if (info.isNotBlank()) Text(info, color = Muted, fontSize = 12.sp)
        Text("Server effective-date क्रम, duplicate तारीख आणि immutable historical rates तपासतो. यशस्वी नोंद audit log मध्ये जाते.", color = Muted, fontSize = 11.sp)
        Button(onClick = onBack, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Ink, contentColor = Gold)) { Text("मुख्य Dashboard") }
    }
}

private fun fetchPayrollRate(base: String, token: String, salaryMonth: String): Result<PayrollRateRecord?> = runCatching {
    require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
    val url = base.trim().trimEnd('/') + "/api/payroll/rates?salaryMonth=" + java.net.URLEncoder.encode(salaryMonth, "UTF-8")
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.requestMethod = "GET"; conn.connectTimeout = 15000; conn.readTimeout = 20000
    conn.setRequestProperty("Authorization", "Bearer " + token); conn.setRequestProperty("Accept", "application/json")
    try {
        val code = conn.responseCode
        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
        val json = JSONObject(body)
        if (code !in 200..299) throw IllegalStateException(json.optString("error", "Payroll rate API HTTP " + code))
        val rate = json.optJSONObject("rate") ?: return@runCatching null
        PayrollRateRecord(rate.optString("effective_from"), rate.optInt("da_percent_bp"), rate.optInt("hra_percent_bp"), rate.optInt("ta_amount"), rate.optInt("group_insurance_amount"))
    } finally { conn.disconnect() }
}

private fun savePayrollRate(base: String, token: String, salaryMonth: String, daBp: Int, hraBp: Int, ta: Int, insurance: Int): Result<Unit> = runCatching {
    require(base.startsWith("https://")) { "सुरक्षित HTTPS API URL आवश्यक आहे." }
    val canonicalMonth = apiMonth(salaryMonth)
        ?: salaryMonth.takeIf { it.matches(Regex("\\d{4}-(0[1-9]|1[0-2])")) }
        ?: throw IllegalArgumentException("महिना MMM-YYYY स्वरूपात निवडा.")
    val conn = URL(base.trim().trimEnd('/') + "/api/payroll/rates").openConnection() as HttpURLConnection
    conn.requestMethod = "POST"; conn.connectTimeout = 15000; conn.readTimeout = 25000; conn.doOutput = true
    conn.setRequestProperty("Authorization", "Bearer " + token); conn.setRequestProperty("Content-Type", "application/json")
    val payload = JSONObject().put("effectiveFrom", "$canonicalMonth-01").put("daPercentBp", daBp).put("hraPercentBp", hraBp).put("taAmount", ta).put("groupInsuranceAmount", insurance)
    try {
        conn.outputStream.use { it.write(payload.toString().toByteArray(StandardCharsets.UTF_8)) }
        val code = conn.responseCode
        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
        val json = JSONObject(body)
        if (code !in 200..299 || !json.optBoolean("created")) throw IllegalStateException(json.optString("error", "Payroll rate save failed (HTTP " + code + ")."))
    } finally { conn.disconnect() }
}

@Composable
private fun FixedBottomNavigation(selected: String, onSelect: (String) -> Unit) {
    val items = listOf(Triple("home", "⌂", "Home"), Triple("employees", "♙", "Employees"), Triple("salary", "₹", "Salary"), Triple("reports", "▤", "Reports"), Triple("settings", "⚙", "Settings"))
    Row(Modifier.fillMaxWidth().shadow(9.dp, RoundedCornerShape(20.dp)).background(Color(0xFF18385F), RoundedCornerShape(20.dp)).border(2.dp, Color(0xFFD8B45A), RoundedCornerShape(20.dp)).padding(horizontal = 4.dp, vertical = 7.dp), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.CenterVertically) {
        items.forEach { (key, icon, label) ->
            val active = selected == key
            Column(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(if (active) Color(0xFF2A4B70) else Color.Transparent).clickable { onSelect(key) }.padding(vertical = 5.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(icon, color = if (active) Color(0xFFFFD36A) else Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                Text(label, color = if (active) Color(0xFFFFD36A) else Color.White, fontSize = 9.sp, fontWeight = FontWeight.Bold, maxLines = 1)
            }
        }
    }
}

@Composable
private fun PremiumConfirmDialog(title: String, message: String, icon: String, confirmLabel: String, cancelLabel: String, confirmPalette: String = "gold", onDismiss: () -> Unit, onConfirm: () -> Unit) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        val shape = RoundedCornerShape(28.dp)
        Column(Modifier.fillMaxWidth(0.92f).shadow(22.dp, shape).clip(shape).background(Color(0xFFFFFEF6)).border(2.dp, Color(0xFFD8B45A), shape).padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(15.dp)) {
            Box(Modifier.size(78.dp).shadow(9.dp, RoundedCornerShape(22.dp)).background(Brush.verticalGradient(listOf(Color(0xFF65C7EE), Color(0xFF176A9F), Color(0xFF0B3D68))), RoundedCornerShape(22.dp)).border(2.dp, Color(0xFFE6D18A), RoundedCornerShape(22.dp)), contentAlignment = Alignment.Center) { Text(icon, fontSize = 34.sp) }
            Text(if (title.contains("अॅप")) title.replace("अॅप", "ॲप") else title, color = Color(0xFF173452), fontSize = 23.sp, fontWeight = FontWeight.ExtraBold, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            Text(message, color = Color(0xFF52657A), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                Premium3DButton(cancelLabel, modifier = Modifier.weight(1f), palette = "green", textColor = Color.White, fontSize = 14.sp, onClick = onDismiss)
                Premium3DButton(confirmLabel, modifier = Modifier.weight(1f), palette = "red", textColor = Color.White, fontSize = 14.sp, onClick = onConfirm)
            }
        }
    }
}

@Composable
private fun DashboardHome(
    totalEmployees: Int,
    primaryEmployees: Int,
    secondaryEmployees: Int,
    onEmployees: () -> Unit,
    onSalary: () -> Unit,
    onDifference: () -> Unit,
    onPay: () -> Unit,
    onReports: () -> Unit,
    onBackup: () -> Unit,
    onNewBill: () -> Unit,
    onHistory: () -> Unit,
    onAddEmployee: () -> Unit,
    onBulkHistory: () -> Unit
) {
    val panel = Color(0xFF1B3153)
    val ink = Color(0xFF18385F)
    val gold = Color(0xFFD6AD4D)
    val titleBrown = Color(0xFFFFD36A)
    Column(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
        Card(
            modifier = Modifier.fillMaxWidth().border(2.dp, gold, RoundedCornerShape(22.dp)),
            shape = RoundedCornerShape(22.dp),
            colors = CardDefaults.cardColors(containerColor = ink)
        ) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("☰", color = gold, fontSize = 24.sp, modifier = Modifier.clickable { onReports() })
                Text("वेतन व्यवस्थापन", color = Color(0xFFFFD36A), fontSize = 18.sp, lineHeight = 23.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, modifier = Modifier.weight(1f))
                Box(Modifier.size(42.dp).border(2.dp, gold, RoundedCornerShape(50)), contentAlignment = Alignment.Center) { Text("A", color = gold, fontWeight = FontWeight.Bold, fontSize = 19.sp) }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SummaryTile("♙", "एकूण कर्मचारी", totalEmployees.toString(), "Active कर्मचारी", Color(0xFF4777A8), Modifier.weight(1f))
            SummaryTile("P", "प्राथमिक", primaryEmployees.toString(), "Active कर्मचारी", Color(0xFF2A9878), Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SummaryTile("S", "माध्यमिक", secondaryEmployees.toString(), "Active कर्मचारी", Color(0xFF8A61AE), Modifier.weight(1f))
            SummaryTile("▤", "चालू महिन्याचे बिल", "स्थिती तपासा", "Monthly Salary Bill उघडा", Color(0xFFB78638), Modifier.weight(1f), onSalary)
        }
        Card(
            modifier = Modifier.fillMaxWidth().border(2.dp, gold, RoundedCornerShape(18.dp)),
            shape = RoundedCornerShape(18.dp), colors = CardDefaults.cardColors(containerColor = panel)
        ) {
            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("मुख्य विभाग", color = titleBrown, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, modifier = Modifier.weight(1f))
                    Text("सर्व महत्त्वाच्या सुविधा", color = Color(0xFFD5E0F0), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ModuleTile("♙", "Employee\nMaster", Color(0xFFB8E9D1), Color(0xFF087A4A), onEmployees, Modifier.weight(1f))
                    ModuleTile("▤", "Monthly\nSalary Bill", Color(0xFFB9DDF8), Color(0xFF1265A8), onSalary, Modifier.weight(1f))
                    ModuleTile("⇄", "Difference\nBill", Color(0xFFE1C5F0), Color(0xFF7615B6), onDifference, Modifier.weight(1f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ModuleTile("₹", "Pay Profile\nSetup", Color(0xFFF8DDAA), Color(0xFFB96A08), onPay, Modifier.weight(1f))
                    ModuleTile("⇅", "Bulk Pay &\nPension", Color(0xFFFFE0A8), Color(0xFF9B6A12), onBulkHistory, Modifier.weight(1f))
                    ModuleTile("▤", "Reports &\nHistory", Color(0xFFBDECE6), Color(0xFF087C75), onReports, Modifier.weight(1f))
                    ModuleTile("⚙", "Settings &\nBackup", Color(0xFFF3C4D6), Color(0xFFB51D58), onBackup, Modifier.weight(1f))
                }
            }
        }
        Card(
            modifier = Modifier.fillMaxWidth().border(2.dp, gold, RoundedCornerShape(18.dp)),
            shape = RoundedCornerShape(18.dp), colors = CardDefaults.cardColors(containerColor = panel)
        ) {
            Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Quick Actions", color = titleBrown, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ModuleTile("+", "नवीन वेतन\nबिल", Color(0xFFB9DDF8), Color(0xFF1265A8), onNewBill, Modifier.weight(1f))
                    ModuleTile("◴", "मागील वेतन\nबिले", Color(0xFFE1C5F0), Color(0xFF7615B6), onHistory, Modifier.weight(1f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ModuleTile("♙", "कर्मचारी\nजोडा", Color(0xFFB8E9D1), Color(0xFF087A4A), onAddEmployee, Modifier.weight(1f))
                    ModuleTile("▣", "PDF / Print", Color(0xFFBDECE6), Color(0xFF087C75), onReports, Modifier.weight(1f))
                }
            }
        }

    }
}

@Composable
private fun SummaryTile(icon: String, title: String, value: String, caption: String, accent: Color, modifier: Modifier, onClick: () -> Unit = {}) {
    val shape = RoundedCornerShape(18.dp)
    Box(modifier.height(132.dp).shadow(7.dp, shape).clip(shape).background(accent.copy(alpha = 0.9f), shape).border(1.5.dp, Color(0xFFE5D29B), shape).clickable { onClick() }.padding(bottom = 4.dp)) {
        Column(Modifier.fillMaxSize().clip(shape).background(Brush.verticalGradient(listOf(Color(0xFFFFFEFF), Color(0xFFF1F5FA), accent.copy(alpha = 0.18f)))).border(1.dp, accent.copy(alpha = 0.45f), shape).padding(vertical = 12.dp, horizontal = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text("$icon  $title", color = Color(0xFF263E5C), fontWeight = FontWeight.ExtraBold, fontSize = 12.sp, textAlign = androidx.compose.ui.text.style.TextAlign.Center, maxLines = 2, lineHeight = 15.sp)
            if (title == "चालू महिन्याचे बिल") {
                Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
                    Text(caption, color = Color(0xFF17385F), fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, lineHeight = 19.sp, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                }
            } else {
                Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
                    Text(value, color = Color(0xFF17385F), fontWeight = FontWeight.ExtraBold, fontSize = 26.sp, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                }
                Text(caption, color = Color(0xFF344B66), fontSize = 11.sp, fontWeight = FontWeight.Bold, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            }
        }
    }
}

@Composable
private fun ModuleTile(icon: String, title: String, bg: Color, accent: Color, onClick: () -> Unit, modifier: Modifier) {
    val shape = RoundedCornerShape(18.dp)
    val palette = when {
        title.contains("Employee") || title.contains("कर्मचारी") -> listOf(Color(0xFF8BDFFF), Color(0xFF1688D9), Color(0xFF064A91))
        title.contains("Monthly") || title.contains("PDF") -> listOf(Color(0xFF9DF5F0), Color(0xFF12A8A0), Color(0xFF075A62))
        title.contains("Difference") || title.contains("मागील") -> listOf(Color(0xFFE1C1FF), Color(0xFF9149E0), Color(0xFF4B208E))
        title.contains("Pay Profile") -> listOf(Color(0xFFFFF0B5), Color(0xFFE0B43D), Color(0xFF8E5B12))
        title.contains("Reports") -> listOf(Color(0xFF8BDFFF), Color(0xFF1688D9), Color(0xFF064A91))
        title.contains("Settings") -> listOf(Color(0xFFFFA6B0), Color(0xFFE6384F), Color(0xFF94152E))
        else -> listOf(Color(0xFF9BFFC5), Color(0xFF18B66A), Color(0xFF056238))
    }
    Box(modifier.height(132.dp).shadow(10.dp, shape).clip(shape).background(palette.last(), shape).border(1.6.dp, Color(0xFFFFE6A0), shape).clickable { onClick() }.padding(bottom = 5.dp)) {
        Column(Modifier.fillMaxSize().clip(shape).background(Brush.verticalGradient(palette)).border(1.dp, Color.White.copy(alpha = 0.72f), shape).padding(horizontal = 5.dp, vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Text(icon, color = Color.White, fontSize = 36.sp, fontWeight = FontWeight.ExtraBold)
            Text(title, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 12.sp, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        }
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
