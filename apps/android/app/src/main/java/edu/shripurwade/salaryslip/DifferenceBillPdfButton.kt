package edu.shripurwade.salaryslip

import android.content.ContentValues
import android.os.Environment
import android.provider.MediaStore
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

@Composable
fun DifferenceBillPdfButton(apiBase:String,token:String,billId:String,onMessage:(String,Boolean)->Unit){
    val context=LocalContext.current
    val scope= rememberCoroutineScope()
    var busy by remember{mutableStateOf(false)}
    var confirm by remember{mutableStateOf(false)}
    Button(onClick={confirm=true},enabled=!busy,colors=ButtonDefaults.buttonColors(
        containerColor=Color(0xFFD8B45A),contentColor=Color(0xFF101D3A))){
        Text(if(busy)"PDF तयार होत आहे..." else "PDF Report")
    }
    if(confirm){
        Native3DConfirmDialog(
            title="PDF Report तयार करायचा?",
            message="निवडलेल्या Difference Bill चा PDF तयार करून Downloads/Salary Slip मध्ये जतन केला जाईल.",
            icon="📄",
            confirmLabel="होय, PDF तयार करा",
            cancelLabel="रद्द करा",
            confirmEnabled=!busy,
            onDismiss={confirm=false},
            onConfirm={
                confirm=false
                busy=true
                scope.launch{
                    try{
                        val file=withContext(Dispatchers.IO){
                            val connection=URL(apiBase.trimEnd('/')+"/api/difference/bills/"+billId+"/pdf").openConnection() as HttpURLConnection
                            connection.requestMethod="GET";connection.connectTimeout=15000;connection.readTimeout=60000
                            connection.setRequestProperty("Authorization","Bearer $token")
                            connection.setRequestProperty("Accept","application/pdf")
                            val code=connection.responseCode
                            val stream=if(code in 200..299)connection.inputStream else connection.errorStream
                            val bytes=stream?.use{it.readBytes()}?:ByteArray(0)
                            if(code !in 200..299)throw IllegalStateException(runCatching{JSONObject(String(bytes)).optString("error")}.getOrNull().orEmpty().ifBlank{"PDF HTTP $code"})
                            if(!connection.contentType.orEmpty().contains("application/pdf",true)||bytes.size<1000||String(bytes.copyOfRange(0,4),Charsets.US_ASCII)!="%PDF")
                                throw IllegalStateException("Server कडून वैध PDF मिळाला नाही.")
                            val name=connection.getHeaderField("Content-Disposition")?.substringAfter("filename=")?.trim('"')
                                ?.takeIf{it.isNotBlank()}?:"Difference Bill.pdf"
                            connection.disconnect()
                            Pair(bytes,name)
                        }
                        withContext(Dispatchers.IO){
                            val values=ContentValues().apply{
                                put(MediaStore.Downloads.DISPLAY_NAME,file.second)
                                put(MediaStore.Downloads.MIME_TYPE,"application/pdf")
                                put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/Salary Slip")
                                put(MediaStore.Downloads.IS_PENDING,1)
                            }
                            val uri=context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values)
                                ?:throw IllegalStateException("Downloads मध्ये PDF जतन करता आला नाही.")
                            try{
                                context.contentResolver.openOutputStream(uri)?.use{it.write(file.first)}
                                    ?:throw IllegalStateException("PDF लिहिता आला नाही.")
                                context.contentResolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
                            }catch(e:Exception){context.contentResolver.delete(uri,null,null);throw e}
                        }
                        onMessage("Difference Bill PDF Downloads/Salary Slip मध्ये जतन झाला.",false)
                    }catch(e:Exception){onMessage(e.message?:"PDF डाउनलोड अयशस्वी.",true)}
                    busy=false
                }
            }
        )
    }
}
