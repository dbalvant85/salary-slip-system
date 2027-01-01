package edu.shripurwade.salaryslip

import android.app.Application
import android.content.ContentValues
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.ByteArrayOutputStream
import java.io.PrintStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Temporary diagnostic capture for field testing. On an uncaught app crash,
 * saves the exception and complete stack trace to Downloads/Salary Slip.
 */
class SalarySlipApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            runCatching {
                val bytes = ByteArrayOutputStream().use { buffer ->
                    PrintStream(buffer, true, "UTF-8").use { stream ->
                        stream.println("Salary Slip System crash diagnostic")
                        stream.println("Timestamp: " + SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date()))
                        stream.println("Android: " + Build.VERSION.RELEASE + " (SDK " + Build.VERSION.SDK_INT + ")")
                        stream.println("Device: " + Build.MANUFACTURER + " " + Build.MODEL)
                        stream.println("Thread: " + thread.name)
                        stream.println()
                        throwable.printStackTrace(stream)
                    }
                    buffer.toByteArray()
                }
                val stamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, "SalarySlip_Crash_$stamp.txt")
                    put(MediaStore.Downloads.MIME_TYPE, "text/plain")
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Salary Slip")
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                if (uri != null) {
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        contentResolver.update(uri, ContentValues().apply {
                            put(MediaStore.Downloads.IS_PENDING, 0)
                        }, null, null)
                    }
                }
            }
            previous?.uncaughtException(thread, throwable)
        }
    }
}
