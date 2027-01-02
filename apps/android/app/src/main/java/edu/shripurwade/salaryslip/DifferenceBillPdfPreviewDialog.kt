package edu.shripurwade.salaryslip

import android.content.ContentValues
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import android.content.Context
import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

private data class PdfPreviewPage(val number: Int, val bitmap: Bitmap)

@Composable
fun DifferenceBillPdfPreviewDialog(
    pdfBytes: ByteArray,
    fileName: String,
    onDismiss: () -> Unit,
    onSave: () -> Unit
) {
    var pages by remember(pdfBytes) { mutableStateOf<List<PdfPreviewPage>>(emptyList()) }
    var loading by remember(pdfBytes) { mutableStateOf(true) }
    var error by remember(pdfBytes) { mutableStateOf("") }

    LaunchedEffect(pdfBytes) {
        loading = true
        error = ""
        val result = withContext(Dispatchers.IO) { renderPdfPreviewPages(pdfBytes) }
        result.onSuccess { pages = it }.onFailure { error = it.message ?: "PDF Preview उघडता आला नाही." }
        loading = false
    }

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(
            modifier = Modifier.fillMaxWidth(0.96f).heightIn(max = 760.dp)
                .backgroundPreviewSurface().padding(14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text("PDF Preview", color = Color(0xFF17233F), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
            Text(fileName, color = Color(0xFF52657A), fontSize = 12.sp)
            when {
                loading -> CircularProgressIndicator(color = Color(0xFFD8B45A))
                error.isNotBlank() -> Text(error, color = Color(0xFFB42332))
                else -> LazyColumn(
                    modifier = Modifier.weight(1f, fill = true).fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    itemsIndexed(pages) { _, page ->
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text("Page ${page.number}", color = Color(0xFF17233F), fontWeight = FontWeight.Bold)
                            androidx.compose.foundation.Image(
                                bitmap = page.bitmap.asImageBitmap(),
                                contentDescription = "PDF page ${page.number}",
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(onClick = onDismiss, modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF23466B))) {
                    Text("रद्द करा")
                }
                Button(onClick = onSave, enabled = !loading && error.isBlank() && pages.isNotEmpty(),
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD8B45A), contentColor = Color(0xFF17233F))) {
                    Text("Download PDF", fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

private fun Column.backgroundPreviewSurface(): Modifier =
    Modifier.then(Modifier.padding(0.dp)).then(
        Modifier.background(Color(0xFFF7F9FC), androidx.compose.foundation.shape.RoundedCornerShape(20.dp))
    )

private fun renderPdfPreviewPages(bytes: ByteArray): Result<List<PdfPreviewPage>> = runCatching {
    val temp = File.createTempFile("salary-slip-preview-", ".pdf")
    try {
        temp.writeBytes(bytes)
        val descriptor = ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY)
        descriptor.use { pfd ->
            PdfRenderer(pfd).use { renderer ->
                val rendered = ArrayList<PdfPreviewPage>(renderer.pageCount)
                for (index in 0 until renderer.pageCount) {
                    renderer.openPage(index).use { page ->
                        val scale = 2
                        val bitmap = Bitmap.createBitmap(page.width * scale, page.height * scale, Bitmap.Config.ARGB_8888)
                        bitmap.eraseColor(android.graphics.Color.WHITE)
                        page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                        rendered.add(PdfPreviewPage(index + 1, bitmap))
                    }
                }
                rendered
            }
        }
    } finally {
        temp.delete()
    }
}

fun saveDifferencePdfToDownloads(context: Context, bytes: ByteArray, requestedName: String) {
    val safeName = requestedName.substringAfterLast('/').substringAfterLast('\\')
        .replace(Regex("[\\\\:*?\\\"<>|]"), "_").trim().ifBlank { "Difference Bill.pdf" }
    val base = safeName.substringBeforeLast('.', safeName).ifBlank { "Difference Bill" }
    val extension = if (safeName.endsWith(".pdf", true)) ".pdf" else ".pdf"
    val uniqueName = "$base-${System.currentTimeMillis()}$extension"
    val relativePath = Environment.DIRECTORY_DOWNLOADS + "/Salary Slip/"
    val values = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, uniqueName)
        put(MediaStore.Downloads.MIME_TYPE, "application/pdf")
        put(MediaStore.Downloads.RELATIVE_PATH, relativePath)
        put(MediaStore.Downloads.IS_PENDING, 1)
    }
    val resolver = context.contentResolver
    val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
        ?: throw IllegalStateException("Downloads/Salary Slip मध्ये PDF साठी नवीन फाईल तयार करता आली नाही.")
    try {
        resolver.openOutputStream(uri, "w")?.use { it.write(bytes) }
            ?: throw IllegalStateException("PDF फाईलमध्ये डेटा लिहिता आला नाही.")
        val updated = resolver.update(uri, ContentValues().apply {
            put(MediaStore.Downloads.IS_PENDING, 0)
        }, null, null)
        if (updated <= 0) throw IllegalStateException("PDF सेव्ह झाला; पण Download पूर्ण करता आला नाही.")
    } catch (error: Exception) {
        resolver.delete(uri, null, null)
        throw error
    }
}
