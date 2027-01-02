package edu.shripurwade.salaryslip

import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

private data class DifferencePdfFile(val bytes: ByteArray, val name: String)

@Composable
fun DifferenceBillPdfButton(apiBase: String, token: String, billId: String, onMessage: (String, Boolean) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf(false) }
    var previewFile by remember { mutableStateOf<DifferencePdfFile?>(null) }

    Button(
        onClick = { confirm = true },
        enabled = !busy,
        colors = ButtonDefaults.buttonColors(
            containerColor = Color(0xFFD8B45A),
            contentColor = Color(0xFF101D3A)
        )
    ) {
        Text(if (busy) "PDF तयार होत आहे..." else "PDF Report")
    }

    if (confirm) {
        Native3DConfirmDialog(
            title = "PDF Report तयार करायचा?",
            message = "निवडलेल्या Difference Bill चा PDF आधी Preview मध्ये दाखवला जाईल. Preview तपासल्यानंतरच तो Downloads/Salary Slip मध्ये सेव्ह होईल.",
            icon = "📄",
            confirmLabel = "होय, Preview दाखवा",
            cancelLabel = "रद्द करा",
            confirmEnabled = !busy,
            onDismiss = { confirm = false },
            onConfirm = {
                confirm = false
                busy = true
                scope.launch {
                    try {
                        val file = withContext(Dispatchers.IO) {
                            val connection = URL(
                                apiBase.trimEnd('/') + "/api/difference/bills/" + billId + "/pdf"
                            ).openConnection() as HttpURLConnection
                            try {
                                connection.requestMethod = "GET"
                                connection.connectTimeout = 15000
                                connection.readTimeout = 60000
                                connection.setRequestProperty("Authorization", "Bearer $token")
                                connection.setRequestProperty("Accept", "application/pdf")
                                val code = connection.responseCode
                                val stream = if (code in 200..299) connection.inputStream else connection.errorStream
                                val bytes = stream?.use { it.readBytes() } ?: ByteArray(0)
                                if (code !in 200..299) {
                                    val serverMessage = runCatching {
                                        JSONObject(String(bytes, Charsets.UTF_8)).optString("error")
                                    }.getOrNull().orEmpty()
                                    throw IllegalStateException(serverMessage.ifBlank { "PDF HTTP $code" })
                                }
                                if (!connection.contentType.orEmpty().contains("application/pdf", true) ||
                                    bytes.size < 1000 ||
                                    String(bytes.copyOfRange(0, 4), Charsets.US_ASCII) != "%PDF"
                                ) {
                                    throw IllegalStateException("Server कडून वैध PDF मिळाला नाही.")
                                }
                                val disposition = connection.getHeaderField("Content-Disposition").orEmpty()
                                val name = Regex("filename\*?=(?:UTF-8''|\\")?([^\\\";]+)", RegexOption.IGNORE_CASE)
                                    .find(disposition)?.groupValues?.getOrNull(1)?.trim()
                                    ?.takeIf { it.isNotBlank() } ?: "Difference Bill.pdf"
                                DifferencePdfFile(bytes, name)
                            } finally {
                                connection.disconnect()
                            }
                        }
                        previewFile = file
                    } catch (error: Exception) {
                        onMessage(error.message ?: "PDF तयार करणे अयशस्वी.", true)
                    } finally {
                        busy = false
                    }
                }
            }
        )
    }

    previewFile?.let { file ->
        DifferenceBillPdfPreviewDialog(
            pdfBytes = file.bytes,
            fileName = file.name,
            onDismiss = { previewFile = null },
            onSave = {
                previewFile = null
                busy = true
                scope.launch {
                    try {
                        withContext(Dispatchers.IO) {
                            saveDifferencePdfToDownloads(context, file.bytes, file.name)
                        }
                        onMessage("PDF Downloads/Salary Slip मध्ये यशस्वीपणे सेव्ह झाला.", false)
                    } catch (error: Exception) {
                        onMessage(error.message ?: "PDF डाउनलोड अयशस्वी.", true)
                    } finally {
                        busy = false
                    }
                }
            }
        )
    }
}
