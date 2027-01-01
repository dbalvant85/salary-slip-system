package edu.shripurwade.salaryslip

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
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

private val DifferenceGold = Color(0xFFD8B45A)
private val DifferenceInk = Color(0xFF17233F)
private val DifferenceMuted = Color(0xFFC2CEE0)

private data class DifferenceEmployeeOption(val id:String,val name:String,val department:String,val designation:String)
private data class DifferenceSavedBill(val id:String,val period:String,val status:String,val arrears:Long,val recovery:Long,val net:Long)

private fun differenceRequest(base:String,token:String,path:String,method:String="GET",body:JSONObject?=null):JSONObject{
    val connection=(URL(base.trimEnd('/')+path).openConnection() as HttpURLConnection)
    connection.requestMethod=method
    connection.connectTimeout=15000
    connection.readTimeout=30000
    connection.setRequestProperty("Authorization","Bearer $token")
    connection.setRequestProperty("Accept","application/json")
    if(body!=null){
        connection.doOutput=true
        connection.setRequestProperty("Content-Type","application/json")
        connection.outputStream.use{it.write(body.toString().toByteArray(Charsets.UTF_8))}
    }
    val code=connection.responseCode
    val stream=if(code in 200..299)connection.inputStream else connection.errorStream
    val raw=stream?.bufferedReader(Charsets.UTF_8)?.use{it.readText()}?: "{}"
    connection.disconnect()
    val result=JSONObject(raw)
    if(code !in 200..299)throw IllegalStateException(result.optString("error","HTTP $code"))
    return result
}

@Composable
fun DifferenceBillScreen(apiBase:String,token:String,onBack:()->Unit){
    val scope=rememberCoroutineScope()
    var tab by remember{mutableStateOf("CREATE")}
    var employees by remember{mutableStateOf<List<DifferenceEmployeeOption>>(emptyList())}
    var selectedEmployee by remember{mutableStateOf("")}
    var department by remember{mutableStateOf("PRIMARY")}
    var periodFrom by remember{mutableStateOf("2016-06")}
    var periodTo by remember{mutableStateOf("2020-12")}
    var basicDrawn by remember{mutableStateOf("")}
    var gradeDrawn by remember{mutableStateOf("0")}
    var daDrawn by remember{mutableStateOf("")}
    var hraDrawn by remember{mutableStateOf("")}
    var taDrawn by remember{mutableStateOf("")}
    var basicDue by remember{mutableStateOf("")}
    var gradeDue by remember{mutableStateOf("0")}
    var daDue by remember{mutableStateOf("")}
    var hraDue by remember{mutableStateOf("")}
    var taDue by remember{mutableStateOf("")}
    var bills by remember{mutableStateOf<List<DifferenceSavedBill>>(emptyList())}
    var result by remember{mutableStateOf<JSONObject?>(null)}
    var busy by remember{mutableStateOf(false)}
    var error by remember{mutableStateOf("")}
    var info by remember{mutableStateOf("")}

    fun refreshBills(){
        busy=true
        scope.launch{
            try{
                val response=withContext(Dispatchers.IO){differenceRequest(apiBase,token,"/api/difference/bills")}
                val array=response.optJSONArray("bills")?:JSONArray()
                bills=(0 until array.length()).map{val b=array.getJSONObject(it);DifferenceSavedBill(
                    b.optString("id"),b.optString("periodFrom")+" ते "+b.optString("periodTo"),b.optString("status"),
                    b.optLong("positiveArrears"),b.optLong("recovery"),b.optLong("netDifference"))}
                error=""
            }catch(e:Exception){error=e.message?: "बिले मिळाली नाहीत."}
            busy=false
        }
    }
    LaunchedEffect(apiBase,token){
        try{
            val response=withContext(Dispatchers.IO){differenceRequest(apiBase,token,"/api/employees?status=ACTIVE")}
            val array=response.optJSONArray("employees")?:JSONArray()
            employees=(0 until array.length()).map{val e=array.getJSONObject(it);DifferenceEmployeeOption(
                e.optString("id"),e.optString("full_name_mr"),e.optString("department_code"),e.optString("designation_code"))}
            if(selectedEmployee.isBlank())selectedEmployee=employees.firstOrNull()?.id.orEmpty()
        }catch(e:Exception){error=e.message?: "कर्मचारी यादी मिळाली नाही."}
    }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
            Text("Difference Bill",color=DifferenceGold,fontWeight=FontWeight.Bold,fontSize=20.sp)
            TextButton(onClick=onBack){Text("Dashboard",color=DifferenceGold)}
        }
        Text("DRAWN आणि DUE वेतनातील फरक • अधिकृत History आधारित गणना",color=DifferenceMuted,fontSize=12.sp)
        Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
            listOf("CREATE" to "बिल तयार करा","HISTORY" to "History नोंद","SAVED" to "Saved Bills").forEach{(key,label)->
                Button(onClick={tab=key;if(key=="SAVED")refreshBills()},colors=ButtonDefaults.buttonColors(
                    containerColor=if(tab==key)DifferenceGold else DifferenceInk,
                    contentColor=if(tab==key)Color(0xFF101D3A) else Color.White
                ),modifier=Modifier.weight(1f)){Text(label,fontSize=10.sp,fontWeight=FontWeight.Bold)}
            }
        }
        if(error.isNotBlank())InfoCard(error,true)
        if(info.isNotBlank())InfoCard(info,false)

        when(tab){
            "CREATE"->{
                SectionTitle("१. बिलाचा कालावधी")
                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    OutlinedTextField(periodFrom,{periodFrom=it},Modifier.weight(1f),label={Text("From (YYYY-MM)")},singleLine=true)
                    OutlinedTextField(periodTo,{periodTo=it},Modifier.weight(1f),label={Text("To (YYYY-MM)")},singleLine=true)
                }
                SectionTitle("२. विभाग निवडा")
                Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                    listOf("PRIMARY" to "प्राथमिक","SECONDARY" to "माध्यमिक","ALL" to "दोन्ही","EMPLOYEE" to "एक कर्मचारी").forEach{(key,label)->
                        TextButton(onClick={department=key},modifier=Modifier.weight(1f)){
                            Text(if(department==key)"✓ $label" else label,color=if(department==key)DifferenceGold else DifferenceMuted,fontSize=11.sp)
                        }
                    }
                }
                if(department=="EMPLOYEE"){
                    SectionTitle("कर्मचारी निवडा")
                    employees.forEach{e->if(selectedEmployee==e.id){
                        Text("✓ ${e.name} • ${e.department}",color=DifferenceGold,fontSize=13.sp)
                    }else TextButton(onClick={selectedEmployee=e.id}){Text("${e.name} • ${e.department}",color=Color.White)}}
                }
                Button(onClick={
                    busy=true;error="";info=""
                    scope.launch{
                        try{
                            val body=JSONObject().put("from",periodFrom.trim()).put("to",periodTo.trim()).put("scope",department)
                                .put("employeeId",if(department=="EMPLOYEE")selectedEmployee else "")
                            val response=withContext(Dispatchers.IO){differenceRequest(apiBase,token,"/api/difference/preview","POST",body)}
                            result=response
                            info="Draft तयार झाला. Bill ID: "+response.optString("billId")
                        }catch(e:Exception){error=e.message?: "गणना अयशस्वी.";result=null}
                        busy=false
                    }
                },enabled=!busy&&periodFrom.length==7&&periodTo.length==7&&(department!="EMPLOYEE"||selectedEmployee.isNotBlank()),
                    modifier=Modifier.fillMaxWidth(),colors=ButtonDefaults.buttonColors(containerColor=DifferenceGold,contentColor=Color(0xFF101D3A))){
                    Text(if(busy)"गणना सुरू आहे..." else "Calculate & Save Draft",fontWeight=FontWeight.Bold)
                }
                result?.let{r->
                    SectionTitle("गणना सारांश")
                    val totals=r.optJSONObject("totals")?:JSONObject()
                    SummaryLine("एकूण कर्मचारी",r.optJSONArray("employees")?.length()?.toString()?: "—")
                    SummaryLine("महिनानिहाय नोंदी",r.optJSONArray("rows")?.length()?.toString()?: "—")
                    SummaryLine("Basic फरक",money(totals.optLong("basic")))
                    SummaryLine("Grade Pay फरक",money(totals.optLong("grade")))
                    SummaryLine("DA फरक",money(totals.optLong("da")))
                    SummaryLine("HRA फरक",money(totals.optLong("hra")))
                    SummaryLine("TA फरक",money(totals.optLong("ta")))
                    SummaryLine("एकूण फरक",money(r.optLong("netDifference")),true)
                    SummaryLine("थकबाकी (+)",money(r.optLong("positiveArrears")))
                    SummaryLine("Recovery (−)",money(r.optLong("recovery")))
                    val rows=r.optJSONArray("rows")?:JSONArray()
                    SectionTitle("कर्मचारी / महिना तपशील")
                    for(i in 0 until minOf(rows.length(),100)){
                        val row=rows.getJSONObject(i)
                        SummaryLine("${row.optString("employeeName")} • ${row.optString("month")}",money(row.optLong("difference")))
                    }
                    if(rows.length()>100)Text("पहिल्या 100 नोंदी दाखवल्या आहेत. पूर्ण नोंदी Saved Bill मध्ये सुरक्षित आहेत.",color=DifferenceMuted,fontSize=11.sp)
                    Button(onClick={
                        busy=true
                        scope.launch{try{
                            withContext(Dispatchers.IO){differenceRequest(apiBase,token,"/api/difference/bills/lock","POST",JSONObject().put("billId",r.optString("billId")))}
                            info="बिल Final Locked झाले.";refreshBills()
                        }catch(e:Exception){error=e.message?: "Lock अयशस्वी."};busy=false}
                    },enabled=!busy,modifier=Modifier.fillMaxWidth(),colors=ButtonDefaults.buttonColors(containerColor=DifferenceGold,contentColor=Color(0xFF101D3A))){
                        Text("Confirm & Final Lock",fontWeight=FontWeight.Bold)
                    }
                }
            }
            "HISTORY"->{
                SectionTitle("कर्मचारी निवडा")
                employees.forEach{e->if(selectedEmployee==e.id)Text("✓ ${e.name} • ${e.department}",color=DifferenceGold)
                    else TextButton(onClick={selectedEmployee=e.id}){Text("${e.name} • ${e.department}",color=Color.White)}}
                SectionTitle("Effective Period")
                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    OutlinedTextField(periodFrom,{periodFrom=it},Modifier.weight(1f),label={Text("From YYYY-MM")},singleLine=true)
                    OutlinedTextField(periodTo,{periodTo=it},Modifier.weight(1f),label={Text("To YYYY-MM")},singleLine=true)
                }
                SectionTitle("DRAWN — प्रत्यक्ष अदा केलेले")
                AmountField("Basic Pay (₹)",basicDrawn){basicDrawn=it}
                AmountField("Grade Pay (₹)",gradeDrawn){gradeDrawn=it}
                AmountField("DA (%)",daDrawn){daDrawn=it}
                AmountField("HRA (%)",hraDrawn){hraDrawn=it}
                AmountField("TA (₹)",taDrawn){taDrawn=it}
                SectionTitle("DUE — देय वेतन")
                AmountField("Basic Pay (₹)",basicDue){basicDue=it}
                AmountField("Grade Pay (₹)",gradeDue){gradeDue=it}
                AmountField("DA (%)",daDue){daDue=it}
                AmountField("HRA (%)",hraDue){hraDue=it}
                AmountField("TA (₹)",taDue){taDue=it}
                Text("ही नोंद निवडलेल्या संपूर्ण कालावधीसाठी समान दर/रक्कम असल्यासच वापरा. बदल झालेल्या महिन्यांसाठी स्वतंत्र effective period नोंदवा.",color=DifferenceMuted,fontSize=11.sp)
                Button(onClick={
                    busy=true;error="";info=""
                    scope.launch{
                        try{
                            val entries=JSONArray()
                            fun add(side:String,component:String,value:String,grade:Int=0){
                                entries.put(JSONObject().put("employeeId",selectedEmployee).put("side",side).put("component",component)
                                    .put("effectiveFrom",periodFrom.trim()).put("effectiveTo",periodTo.trim()).put("value",value.toDouble()).put("gradePay",grade))
                            }
                            add("DRAWN","BASIC",basicDrawn,gradeDrawn.toInt());add("DRAWN","DA",daDrawn);add("DRAWN","HRA",hraDrawn);add("DRAWN","TA",taDrawn)
                            add("DUE","BASIC",basicDue,gradeDue.toInt());add("DUE","DA",daDue);add("DUE","HRA",hraDue);add("DUE","TA",taDue)
                            withContext(Dispatchers.IO){differenceRequest(apiBase,token,"/api/difference/history","POST",JSONObject().put("entries",entries))}
                            info="DRAWN आणि DUE History च्या ८ नोंदी सुरक्षित जतन झाल्या."
                            basicDrawn="";daDrawn="";hraDrawn="";taDrawn="";basicDue="";daDue="";hraDue="";taDue=""
                        }catch(e:Exception){error=e.message?: "History save अयशस्वी."}
                        busy=false
                    }
                },enabled=!busy&&selectedEmployee.isNotBlank()&&listOf(basicDrawn,daDrawn,hraDrawn,taDrawn,basicDue,daDue,hraDue,taDue).all{it.toDoubleOrNull()!=null}&&gradeDrawn.toIntOrNull()!=null&&gradeDue.toIntOrNull()!=null,
                    modifier=Modifier.fillMaxWidth(),colors=ButtonDefaults.buttonColors(containerColor=DifferenceGold,contentColor=Color(0xFF101D3A))){
                    Text(if(busy)"जतन करत आहे..." else "Save 8 History Entries",fontWeight=FontWeight.Bold)
                }
            }
            else->{
                SectionTitle("अलीकडील Difference Bills")
                Button(onClick={refreshBills()},enabled=!busy,colors=ButtonDefaults.buttonColors(containerColor=DifferenceGold,contentColor=Color(0xFF101D3A))){Text("Refresh")}
                bills.forEach{b->
                    Card(colors=CardDefaults.cardColors(containerColor=DifferenceInk),shape=RoundedCornerShape(14.dp)){
                        Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            Text(b.period,color=Color.White,fontWeight=FontWeight.Bold)
                            Text("${b.status} • ${b.id.take(8)}",color=DifferenceMuted,fontSize=11.sp)
                            SummaryLine("थकबाकी",money(b.arrears))
                            SummaryLine("Recovery",money(b.recovery))
                            SummaryLine("Net Difference",money(b.net),true)
                            DifferenceBillPdfButton(apiBase,token,b.id){message,isError->if(isError)error=message else info=message}
                        }
                    }
                }
                if(bills.isEmpty()&&!busy)Text("अद्याप कोणतेही बिल नाही.",color=DifferenceMuted)
            }
        }
        Spacer(Modifier.height(8.dp))
    }
}

@Composable private fun SectionTitle(value:String){Text(value,color=DifferenceGold,fontSize=15.sp,fontWeight=FontWeight.Bold)}
@Composable private fun AmountField(label:String,value:String,onChange:(String)->Unit){
    OutlinedTextField(value=value,onValueChange={if(it.length<=12&&it.all{ch->ch.isDigit()||ch=='.'})onChange(it)},
        modifier=Modifier.fillMaxWidth(),label={Text(label)},singleLine=true)
}
@Composable private fun SummaryLine(label:String,value:String,highlight:Boolean=false){
    Row(Modifier.fillMaxWidth().padding(vertical=3.dp),horizontalArrangement=Arrangement.SpaceBetween){
        Text(label,color=if(highlight)DifferenceGold else DifferenceMuted,fontSize=12.sp,fontWeight=if(highlight)FontWeight.Bold else FontWeight.Normal)
        Text(value,color=if(highlight)DifferenceGold else Color.White,fontSize=12.sp,fontWeight=FontWeight.Bold)
    }
}
@Composable private fun InfoCard(message:String,isError:Boolean){
    Card(colors=CardDefaults.cardColors(containerColor=DifferenceInk),shape=RoundedCornerShape(12.dp)){
        Text(message,Modifier.padding(12.dp),color=if(isError)Color(0xFFFFA8A8) else DifferenceGold,fontSize=12.sp)
    }
}
private fun money(value:Long):String="₹"+String.format("%,d",value)
