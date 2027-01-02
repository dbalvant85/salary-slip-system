package edu.shripurwade.salaryslip

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.OutlinedButton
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
private data class DifferenceSavedEmployee(val name:String,val department:String,val designation:String)
private data class DifferenceSavedBill(val id:String,val period:String,val status:String,val scope:String,val employeeCount:Int,val employees:List<DifferenceSavedEmployee>,val arrears:Long,val recovery:Long,val net:Long)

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
    var historyDepartment by remember{mutableStateOf("PRIMARY")}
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
                bills=(0 until array.length()).map{val b=array.getJSONObject(it)
                    val employeesValue=b.opt("employeesJson")
                    val savedEmployees=when(employeesValue){
                        is JSONArray->employeesValue
                        is String->runCatching{JSONArray(employeesValue)}.getOrDefault(JSONArray())
                        else->JSONArray()
                    }
                    val details=(0 until savedEmployees.length()).map{index->val e=savedEmployees.optJSONObject(index)?:JSONObject()
                        DifferenceSavedEmployee(e.optString("name",e.optString("employeeName",e.optString("full_name_mr","कर्मचारी"))),
                            e.optString("department",e.optString("departmentCode",b.optString("scope"))),
                            e.optString("designation",e.optString("designationCode","")))}
                    DifferenceSavedBill(b.optString("id"),b.optString("periodFrom")+" ते "+b.optString("periodTo"),
                        b.optString("status"),b.optString("scope"),b.optInt("employeeCount"),details,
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

    Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(12.dp)){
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
                    MonthYearPickerField("From",periodFrom,Modifier.weight(1f)){periodFrom=it;result=null}
                    MonthYearPickerField("To",periodTo,Modifier.weight(1f)){periodTo=it;result=null}
                }
                SectionTitle("२. विभाग / कर्मचारी फिल्टर")
                val departmentLabels=mapOf("PRIMARY" to "प्राथमिक","SECONDARY" to "माध्यमिक","ALL" to "दोन्ही विभाग","EMPLOYEE" to "एक कर्मचारी")
                var departmentMenu by remember{mutableStateOf(false)}
                Box(Modifier.fillMaxWidth()){
                    OutlinedButton(onClick={departmentMenu=true},modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(12.dp)){
                        Text("विभाग: ${departmentLabels[department]?:department}",modifier=Modifier.weight(1f),color=Color.White)
                        Text("▾",color=DifferenceGold)
                    }
                    DropdownMenu(expanded=departmentMenu,onDismissRequest={departmentMenu=false}){
                        departmentLabels.forEach{(key,label)->
                            DropdownMenuItem(text={Text((if(department==key)"✓ " else "")+label)},onClick={
                                department=key;departmentMenu=false;result=null
                            })
                        }
                    }
                }
                if(department=="EMPLOYEE"){
                    var employeeMenu by remember{mutableStateOf(false)}
                    val selected=employees.firstOrNull{it.id==selectedEmployee}
                    Box(Modifier.fillMaxWidth()){
                        OutlinedButton(onClick={employeeMenu=true},modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(12.dp)){
                            Text(selected?.let{"${it.name} • ${it.department}"}?:"कर्मचारी निवडा",modifier=Modifier.weight(1f),color=Color.White)
                            Text("▾",color=DifferenceGold)
                        }
                        DropdownMenu(expanded=employeeMenu,onDismissRequest={employeeMenu=false}){
                            employees.forEach{e->
                                DropdownMenuItem(text={Text((if(selectedEmployee==e.id)"✓ " else "")+"${e.name} • ${e.department}")},onClick={
                                    selectedEmployee=e.id;employeeMenu=false;result=null
                                })
                            }
                        }
                    }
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
                    DifferenceBillLockButton(enabled=!busy){
                        busy=true
                        scope.launch{try{
                            withContext(Dispatchers.IO){differenceRequest(apiBase,token,"/api/difference/bills/lock","POST",JSONObject().put("billId",r.optString("billId")))}
                            info="बिल Final Locked झाले.";refreshBills()
                        }catch(e:Exception){error=e.message?: "Lock अयशस्वी."};busy=false}
                    }
                }
            }
            "HISTORY"->{
                SectionTitle("१. विभाग / कर्मचारी फिल्टर")
                val historyDepartmentLabels=mapOf("PRIMARY" to "प्राथमिक","SECONDARY" to "माध्यमिक","ALL" to "दोन्ही विभाग","EMPLOYEE" to "एक कर्मचारी")
                var historyDepartmentMenu by remember{mutableStateOf(false)}
                Box(Modifier.fillMaxWidth()){
                    OutlinedButton(onClick={historyDepartmentMenu=true},modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(12.dp)){
                        Text("विभाग: ${historyDepartmentLabels[historyDepartment]?:historyDepartment}",modifier=Modifier.weight(1f),color=Color.White)
                        Text("▾",color=DifferenceGold)
                    }
                    DropdownMenu(expanded=historyDepartmentMenu,onDismissRequest={historyDepartmentMenu=false}){
                        historyDepartmentLabels.forEach{(key,label)->DropdownMenuItem(
                            text={Text((if(historyDepartment==key)"✓ " else "")+label)},
                            onClick={historyDepartment=key;historyDepartmentMenu=false})}
                    }
                }
                if(historyDepartment=="EMPLOYEE"){
                    var historyEmployeeMenu by remember{mutableStateOf(false)}
                    val historySelected=employees.firstOrNull{it.id==selectedEmployee}
                    Box(Modifier.fillMaxWidth()){
                        OutlinedButton(onClick={historyEmployeeMenu=true},modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(12.dp)){
                            Text(historySelected?.let{"${it.name} • ${it.department}"}?:"कर्मचारी निवडा",modifier=Modifier.weight(1f),color=Color.White)
                            Text("▾",color=DifferenceGold)
                        }
                        DropdownMenu(expanded=historyEmployeeMenu,onDismissRequest={historyEmployeeMenu=false}){
                            employees.filter{historyDepartment=="ALL"||it.department==historyDepartment||historyDepartment=="EMPLOYEE"}.forEach{e->
                                DropdownMenuItem(text={Text((if(selectedEmployee==e.id)"✓ " else "")+"${e.name} • ${e.department}")},
                                    onClick={selectedEmployee=e.id;historyEmployeeMenu=false})
                            }
                        }
                    }
                }
                SectionTitle("२. Effective Period")
                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    MonthYearPickerField("From",periodFrom,Modifier.weight(1f)){periodFrom=it}
                    MonthYearPickerField("To",periodTo,Modifier.weight(1f)){periodTo=it}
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
                    var employeesExpanded by remember(b.id){mutableStateOf(false)}
                    val scopeLabel=when(b.scope){"PRIMARY"->"प्राथमिक";"SECONDARY"->"माध्यमिक";"ALL"->"दोन्ही विभाग";"EMPLOYEE"->"एक कर्मचारी";else->b.scope}
                    Card(colors=CardDefaults.cardColors(containerColor=DifferenceInk),shape=RoundedCornerShape(18.dp),
                        border=BorderStroke(1.dp,Color(0xFF354B6D))){
                        Column(Modifier.fillMaxWidth().padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                            Text(b.period,color=Color.White,fontWeight=FontWeight.ExtraBold,fontSize=17.sp)
                            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
                                Text(scopeLabel,color=DifferenceGold,fontWeight=FontWeight.Bold,fontSize=12.sp)
                                Text(if(b.status=="FINAL_LOCKED")"FINAL LOCKED" else b.status,color=DifferenceMuted,fontSize=10.sp,fontWeight=FontWeight.Bold)
                            }
                            SummaryLine("एकूण कर्मचारी",b.employeeCount.toString())
                            OutlinedButton(onClick={employeesExpanded=!employeesExpanded},modifier=Modifier.fillMaxWidth(),
                                shape=RoundedCornerShape(12.dp),border=BorderStroke(1.dp,DifferenceGold)){
                                Text(if(employeesExpanded)"कर्मचारी यादी लपवा  ▲" else "कर्मचारी यादी पहा  ▼",
                                    color=DifferenceGold,fontWeight=FontWeight.Bold)
                            }
                            if(employeesExpanded){
                                Card(colors=CardDefaults.cardColors(containerColor=Color(0xFF203252)),shape=RoundedCornerShape(12.dp)){
                                    Column(Modifier.fillMaxWidth().padding(10.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
                                        b.employees.forEachIndexed{index,e->
                                            Text("${index+1}. ${e.name}"+(if(e.designation.isNotBlank())" • ${e.designation}" else "")+
                                                (if(e.department.isNotBlank())" • ${e.department}" else ""),
                                                color=Color.White,fontSize=12.sp)
                                        }
                                        if(b.employees.isEmpty())Text("कर्मचारी तपशील उपलब्ध नाही.",color=DifferenceMuted,fontSize=11.sp)
                                    }
                                }
                            }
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


private val DifferenceMonths=listOf("JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC")

@Composable private fun MonthYearPickerField(label:String,value:String,modifier:Modifier=Modifier,onChange:(String)->Unit){
    val parts=value.split("-")
    var month by remember(value){mutableStateOf((parts.getOrNull(1)?.toIntOrNull()?:1).coerceIn(1,12))}
    var year by remember(value){mutableStateOf((parts.getOrNull(0)?.toIntOrNull()?:2016).coerceIn(2001,2050))}
    var dialog by remember{mutableStateOf(false)}
    OutlinedButton(onClick={dialog=true},modifier=modifier.shadow(5.dp,RoundedCornerShape(14.dp)),shape=RoundedCornerShape(14.dp),
        border=BorderStroke(1.dp,DifferenceGold),colors=ButtonDefaults.outlinedButtonColors(containerColor=Color(0xFF203252))){
        Column(Modifier.fillMaxWidth().padding(vertical=3.dp)){
            Text(label.uppercase(),color=DifferenceMuted,fontSize=9.sp,fontWeight=FontWeight.Bold)
            Text("${DifferenceMonths[month-1]} $year",color=DifferenceGold,fontWeight=FontWeight.ExtraBold,fontSize=15.sp)
        }
    }
    if(dialog){
        var yearExpanded by remember{mutableStateOf(false)}
        AlertDialog(
            onDismissRequest={dialog=false},
            modifier=Modifier.shadow(22.dp,RoundedCornerShape(28.dp)).border(1.5.dp,DifferenceGold,RoundedCornerShape(28.dp)),
            shape=RoundedCornerShape(28.dp),
            containerColor=Color(0xFF101C35),
            tonalElevation=18.dp,
            title={
                Column(verticalArrangement=Arrangement.spacedBy(5.dp)){
                    Text("SALARY PERIOD",color=DifferenceGold,fontSize=10.sp,fontWeight=FontWeight.ExtraBold)
                    Text("$label — महिना आणि वर्ष",color=Color.White,fontSize=19.sp,fontWeight=FontWeight.ExtraBold)
                    Text("कालावधी अचूक निवडा",color=DifferenceMuted,fontSize=11.sp)
                }
            },
            text={
                Column(verticalArrangement=Arrangement.spacedBy(13.dp)){
                    Card(colors=CardDefaults.cardColors(containerColor=Color(0xFF1C2D4C)),
                        shape=RoundedCornerShape(18.dp),border=BorderStroke(1.dp,Color(0xFF405779))){
                        Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
                            Text("महिना निवडा",color=DifferenceGold,fontSize=11.sp,fontWeight=FontWeight.Bold)
                            for(row in 0..3){
                                Row(horizontalArrangement=Arrangement.spacedBy(7.dp)){
                                    for(col in 0..2){
                                        val index=row*3+col
                                        val active=month==index+1
                                        Box(Modifier.weight(1f).shadow(if(active)7.dp else 2.dp,RoundedCornerShape(10.dp))
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(if(active)Brush.verticalGradient(listOf(Color(0xFFFFE39A),DifferenceGold,Color(0xFFB98732)))
                                                else Brush.verticalGradient(listOf(Color(0xFF304666),Color(0xFF1D2E4B))))
                                            .border(1.dp,if(active)Color(0xFFFFE9B0) else Color(0xFF526987),RoundedCornerShape(10.dp))
                                            .clickable{month=index+1}.padding(vertical=10.dp),
                                            contentAlignment=androidx.compose.ui.Alignment.Center){
                                            Text(DifferenceMonths[index],color=if(active)Color(0xFF17233F) else Color.White,
                                                fontWeight=FontWeight.ExtraBold,fontSize=11.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }
                    Card(colors=CardDefaults.cardColors(containerColor=Color(0xFF1C2D4C)),
                        shape=RoundedCornerShape(16.dp),border=BorderStroke(1.dp,Color(0xFF405779))){
                        Row(Modifier.fillMaxWidth().padding(horizontal=12.dp,vertical=8.dp),
                            horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=androidx.compose.ui.Alignment.CenterVertically){
                            Column{
                                Text("वर्ष",color=DifferenceMuted,fontSize=10.sp)
                                Text(year.toString(),color=DifferenceGold,fontSize=20.sp,fontWeight=FontWeight.ExtraBold)
                            }
                            Box{
                                Button(onClick={yearExpanded=true},shape=RoundedCornerShape(12.dp),
                                    colors=ButtonDefaults.buttonColors(containerColor=DifferenceGold,contentColor=Color(0xFF17233F))){
                                    Text("वर्ष बदला  ▾",fontWeight=FontWeight.Bold)
                                }
                                DropdownMenu(expanded=yearExpanded,onDismissRequest={yearExpanded=false}){
                                    (2001..2050).forEach{item->
                                        DropdownMenuItem(text={Text((if(year==item)"✓ " else "")+item.toString())},
                                            onClick={year=item;yearExpanded=false})
                                    }
                                }
                            }
                        }
                    }
                    Box(Modifier.fillMaxWidth().shadow(5.dp,RoundedCornerShape(14.dp))
                        .background(Brush.horizontalGradient(listOf(Color(0xFF263E60),Color(0xFF172944))),RoundedCornerShape(14.dp))
                        .border(1.dp,DifferenceGold.copy(alpha=.7f),RoundedCornerShape(14.dp)).padding(13.dp)){
                        Column{
                            Text("निवडलेला कालावधी",color=DifferenceMuted,fontSize=10.sp)
                            Text("${DifferenceMonths[month-1]} $year",color=DifferenceGold,fontSize=22.sp,fontWeight=FontWeight.Black)
                        }
                    }
                }
            },
            confirmButton={
                Button(onClick={onChange("%04d-%02d".format(year,month));dialog=false},shape=RoundedCornerShape(13.dp),
                    colors=ButtonDefaults.buttonColors(containerColor=DifferenceGold,contentColor=Color(0xFF17233F))){
                    Text("निवड निश्चित करा",fontWeight=FontWeight.ExtraBold)
                }
            },
            dismissButton={TextButton(onClick={dialog=false}){Text("रद्द करा",color=DifferenceMuted)}}
        )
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
